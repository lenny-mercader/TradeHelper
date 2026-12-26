"""Cumulative change of several instruments over a period (public: watchlist chart, comparator)."""

from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.config import Settings
from app.routers.deps import PRICES, ClosingDep, SessionDep, SettingsDep, shared_cache
from app.schemas import PerformanceOut, PerformanceSeries
from app.services import performance
from app.services.memo import ttl_cache

router = APIRouter(tags=["performance"])

MAX_SYMBOLS = 10


def _complete(result: PerformanceOut) -> bool:
    """A data source failure may be gone on the next try: don't keep such answers."""
    return "source_unavailable" not in result.errors.values()


@ttl_cache(PRICES, maxsize=32, keep=_complete)  # up to 1 MB each: 10 stocks over 5 years
def _performance(
    session: Session, settings: Settings, wanted: tuple[str, ...], period: str, closing: bool, whole: bool
) -> PerformanceOut:
    result = performance.compute(session, settings, list(wanted), period, closing, whole)
    return PerformanceOut(
        period=period,
        start=result.start,
        end=result.end,
        dates=result.dates,
        series=[
            PerformanceSeries(
                symbol=s.symbol, name=s.name, currency=s.currency, values=s.values
            )
            for s in result.series
        ],
        errors=result.errors,
    )


@router.get("/performance")
def get_performance(
    session: SessionDep,
    settings: SettingsDep,
    response: Response,
    closing: ClosingDep,
    symbols: Annotated[str, Query(description="Comma-separated, e.g. AAPL,MC.PA")],
    period: Annotated[Literal["1M", "6M", "1Y", "5Y"], Query()] = "1Y",
    whole: Annotated[bool, Query(description="The stored history before the period too")] = False,
) -> PerformanceOut:
    """Change in % (EUR) since the period start, one value per date of the shared axis."""
    wanted = tuple(dict.fromkeys(s.strip().upper() for s in symbols.split(",") if s.strip()))
    if not wanted or len(wanted) > MAX_SYMBOLS:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Give 1 to {MAX_SYMBOLS} symbols")

    result = _performance(session, settings, wanted, period, closing, whole)
    if _complete(result):
        shared_cache(response, PRICES)
    return result
