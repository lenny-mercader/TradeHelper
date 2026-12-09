from typing import Annotated

from fastapi import APIRouter, Query

from app.routers.deps import SessionDep
from app.schemas import Heatmap, Movers
from app.services import market

router = APIRouter(prefix="/market", tags=["market"])


@router.get("/movers")
def get_movers(session: SessionDep) -> Movers:
    """Biggest US gainers/losers of the last session (liquid stocks above 1 USD)."""
    data = market.movers(session)
    return Movers(date=market.snapshot_date(session), **data)


@router.get("/heatmap")
def get_heatmap(session: SessionDep, limit: Annotated[int, Query(ge=1, le=200)] = 100) -> Heatmap:
    """Largest liquid US stocks of the last session, by market cap, with their sector."""
    basis, tiles = market.heatmap(session, limit)
    return Heatmap(date=market.snapshot_date(session), size_basis=basis, tiles=tiles)
