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
# keeps them for `s-maxage`, then serves the stale copy while fetching a fresh one in the
# background. Browsers keep nothing (max-age=0): the front behaves exactly as before.
DAILY = 600  # data from the daily refresh: at most 10 min late after it runs
SEARCH = 3600  # the catalog changes weekly
NEWS = 300
LIVE = 60


def shared_cache(response: Response, seconds: int, stale: int = 86400) -> None:
    """Let shared caches (Vercel) keep a public response. Never use on per-user routes."""
    response.headers["Cache-Control"] = (
        f"public, max-age=0, s-maxage={seconds}, stale-while-revalidate={stale}"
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
