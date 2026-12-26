from contextlib import asynccontextmanager
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from starlette.routing import Route

from app import mcp_server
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


app = FastAPI(title="TradeHelper API", lifespan=lifespan)


@app.get("/api/health", tags=["health"])
def health() -> dict[str, str]:
    """Liveness probe for the keep-alive ping. Touches no database or provider, so pinging it
    keeps the Render instance awake without waking Neon or spending API quotas."""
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
