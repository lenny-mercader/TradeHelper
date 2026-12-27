import logging
from collections.abc import AsyncIterator, Iterator
from contextlib import contextmanager
from typing import Annotated, Literal

from fastapi import Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app import limits
from app.auth import CurrentUser
from app.config import Settings, get_settings
from app.db import get_session
from app.models import Instrument
from app.providers.common import NotFoundError, ProviderError
from app.services.instruments import InvalidSymbolError, ensure_loaded

log = logging.getLogger(__name__)

SessionDep = Annotated[Session, Depends(get_session)]
SettingsDep = Annotated[Settings, Depends(get_settings)]


def closing(
    price: Annotated[
        Literal["live", "close"],
        Query(description="close: the last closing price, even while the market is open"),
    ] = "live",
) -> bool:
    """The visitor's choice in their profile. The session in progress is the default; once a market
    is closed, both give its official close."""
    return price == "close"


ClosingDep = Annotated[bool, Depends(closing)]

# Shared-cache lifetimes for public responses (same answer whoever asks): Vercel's network keeps
# them that long (s-maxage), then may serve its old copy `stale` more seconds while it fetches
# a new one. The stale window stays short: browsers apply it too (even with max-age=0), and
# Vercel does not refresh its copy in the background when the window is set in its own
# Vercel-CDN-Cache-Control header (a day-long window kept yesterday's movers for a day).
DAILY = 600  # data from the daily refresh: at most 10 min late after it runs
SEARCH = 3600  # the catalog changes weekly
NEWS = 300
LIVE = 60
PRICES = 180  # figures ending with the latest price (services/live.py keeps it 3 min)


def shared_cache(response: Response, seconds: int, stale: int = 60) -> None:
    """Let Vercel's network keep a public response. Never use on per-user routes."""
    response.headers["Cache-Control"] = (
        f"public, max-age=0, s-maxage={seconds}, stale-while-revalidate={stale}"
    )


def cache_for(seconds: int, stale: int = 60):
    """Route dependency form of shared_cache: `dependencies=[cache_for(DAILY)]`.

    Error responses (HTTPException) are built afresh, so they never carry this header."""

    def set_header(response: Response) -> None:
        shared_cache(response, seconds, stale)

    return Depends(set_header)


async def _own_turn(user_id: CurrentUser) -> AsyncIterator[None]:
    async with limits.portfolio_turns.turn(user_id):
        yield


# For the routes that go through all of a user's trades: `dependencies=[OWN_TURN]`. The turn ends with
# the calculation, not once a slow connection has received the answer.
OWN_TURN = Depends(_own_turn, scope="function")


@contextmanager
def provider_errors() -> Iterator[None]:
    """Map data-provider failures to HTTP errors."""
    try:
        yield
    except InvalidSymbolError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid symbol") from None
    except NotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown symbol") from None
    except ProviderError as exc:
        log.warning("Data source unavailable: %s", exc)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            {"code": "source_unavailable", "params": {}, "message": "Data source unavailable, try again later"},
        ) from None


def load_instrument(session: Session, settings: Settings, symbol: str) -> Instrument:
    with provider_errors():
        return ensure_loaded(session, settings, symbol, visited=True)
