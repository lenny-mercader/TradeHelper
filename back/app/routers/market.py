from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy.orm import Session

from app.routers.deps import DAILY, SessionDep, cache_for
from app.schemas import Heatmap, Movers
from app.services import market
from app.services.memo import ttl_cache

router = APIRouter(prefix="/market", tags=["market"])


@ttl_cache(DAILY)
def _movers(session: Session) -> Movers:
    data = market.movers(session)
    return Movers(date=market.snapshot_date(session), **data)


@ttl_cache(DAILY)
def _heatmap(session: Session, limit: int) -> Heatmap:
    basis, tiles = market.heatmap(session, limit)
    return Heatmap(date=market.snapshot_date(session), size_basis=basis, tiles=tiles)


@router.get("/movers", dependencies=[cache_for(DAILY)])
def get_movers(session: SessionDep) -> Movers:
    """Biggest US gainers/losers of the last session (liquid stocks above 1 USD)."""
    return _movers(session)


@router.get("/heatmap", dependencies=[cache_for(DAILY)])
def get_heatmap(session: SessionDep, limit: Annotated[int, Query(ge=1, le=200)] = 100) -> Heatmap:
    """Largest liquid US stocks of the last session, by market cap, with their sector."""
    return _heatmap(session, limit)
