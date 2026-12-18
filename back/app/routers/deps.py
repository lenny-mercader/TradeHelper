from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated

from fastapi import Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.db import get_session
from app.models import Instrument
from app.providers.common import NotFoundError, ProviderError
from app.services.instruments import InvalidSymbolError, ensure_loaded

SessionDep = Annotated[Session, Depends(get_session)]
SettingsDep = Annotated[Settings, Depends(get_settings)]

# Shared-cache lifetimes for public responses (same answer whoever asks). Vercel's network
# keeps them that long, then serves the stale copy while fetching a fresh one in the background.
# Browsers must not: they apply stale-while-revalidate too (even with max-age=0), so a visitor
# would see yesterday's session first, then today's figures on the next page.
DAILY = 600  # data from the daily refresh: at most 10 min late after it runs
SEARCH = 3600  # the catalog changes weekly
NEWS = 300
LIVE = 60


def shared_cache(response: Response, seconds: int, stale: int = 86400) -> None:
    """Let Vercel's network keep a public response; browsers always ask again (a cheap answer
    from Vercel's copy). Never use on per-user routes."""
    response.headers["Cache-Control"] = "public, max-age=0, must-revalidate"
    # Read by Vercel only: it takes precedence over Cache-Control there, and Vercel removes it
    # from the response the browser gets.
    response.headers["Vercel-CDN-Cache-Control"] = (
        f"max-age={seconds}, stale-while-revalidate={stale}"
    )


def cache_for(seconds: int, stale: int = 86400):
    """Route dependency form of shared_cache: `dependencies=[cache_for(DAILY)]`.

    Error responses (HTTPException) are built afresh, so they never carry this header."""

    def set_header(response: Response) -> None:
        shared_cache(response, seconds, stale)

    return Depends(set_header)


@contextmanager
def provider_errors() -> Iterator[None]:
    """Map data-provider failures to HTTP errors."""
    try:
        yield
    except InvalidSymbolError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Invalid symbol: {exc}") from None
    except NotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown symbol") from None
    except ProviderError as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, f"Data source unavailable: {exc}"
        ) from None


def load_instrument(session: Session, settings: Settings, symbol: str) -> Instrument:
    with provider_errors():
        return ensure_loaded(session, settings, symbol)
