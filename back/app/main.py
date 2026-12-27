import logging
from contextlib import asynccontextmanager
from decimal import InvalidOperation, Overflow
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DataError, IntegrityError, OperationalError
from sqlalchemy.exc import TimeoutError as BusyError
from starlette.routing import Route

from app import mcp_server
from app.config import ON_RENDER
from app.limits import RequestLimits
from app.routers import (
    accounts,
    alerts,
    calendar,
    catalog,
    compare,
    instruments,
    market,
    news,
    performance,
    portfolio,
    portfolios,
    profile,
    search,
    watchlist,
    webhooks,
)
from app.services.instruments import InvalidSymbolError

log = logging.getLogger(__name__)

BACK_DIR = Path(__file__).resolve().parent.parent


def run_migrations() -> None:
    """Apply Alembic migrations on startup, whatever the host (Docker, Render...)."""
    cfg = Config(str(BACK_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACK_DIR / "migrations"))
    command.upgrade(cfg, "head")


@asynccontextmanager
async def lifespan(_: FastAPI):
    run_migrations()
    async with mcp_server.server.session_manager.run():
        yield


# The API's description is for development: nobody needs it on the live server.
app = FastAPI(
    title="TradeHelper API",
    lifespan=lifespan,
    # "/api/portfolios/" is not found, rather than sent to the server's own address, past the site's.
    redirect_slashes=False,
    **({"openapi_url": None, "docs_url": None, "redoc_url": None} if ON_RENDER else {}),
)


@app.exception_handler(InvalidSymbolError)
@app.exception_handler(DataError)
@app.exception_handler(InvalidOperation)
@app.exception_handler(Overflow)
async def impossible_value(request: Request, exc: Exception) -> JSONResponse:
    """A symbol that cannot exist, a number too big for its column, a null character in a text."""
    return JSONResponse({"detail": "Invalid value"}, status_code=422)


@app.exception_handler(IntegrityError)
async def changed_meanwhile(request: Request, exc: IntegrityError) -> JSONResponse:
    """Two requests at once: the account deleted, or the same file imported, while this one ran."""
    return JSONResponse({"detail": "This has just changed: reload the page"}, status_code=409)


@app.exception_handler(BusyError)
@app.exception_handler(OperationalError)
async def database_unavailable(request: Request, exc: Exception) -> JSONResponse:
    """No connection free, or the database is away for a moment: worth another try."""
    log.warning("Database unavailable: %s", type(exc).__name__)
    detail = {"code": "source_unavailable", "params": {}, "message": "Data source unavailable, try again later"}
    return JSONResponse({"detail": detail}, status_code=503)


@app.middleware("http")
async def nothing_kept_by_default(request: Request, call_next):
    """Answers are only stored (browser, Vercel's network) when their route says so (deps.cache_for):
    all the others may hold somebody's own data."""
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "private, no-store")
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    return response


# Added last: it comes first, before anything is read.
app.add_middleware(RequestLimits)


@app.get("/api/health", tags=["health"])
async def health() -> dict[str, str]:
    """Liveness probe for the keep-alive ping. Touches no database or provider, so pinging it
    keeps the Render instance awake without waking Neon or spending API quotas. Async: it answers even when every
    thread is waiting for something, or Render would restart a server that is only busy."""
    return {"status": "ok"}

for module in (
    search,
    instruments,
    watchlist,
    market,
    compare,
    performance,
    portfolio,
    portfolios,
    profile,
    news,
    accounts,
    alerts,
    calendar,
    catalog,
    webhooks,
):
    app.include_router(module.router, prefix="/api")

# The whole MCP application answers on its own two addresses, and only there.
mcp_app = mcp_server.build_app()
for route in mcp_app.routes:
    app.router.routes.append(Route(route.path, endpoint=mcp_app))
