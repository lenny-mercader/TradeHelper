import datetime as dt
from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import FxRate

from app.routers.deps import DAILY, LIVE, ClosingDep, SessionDep, SettingsDep, cache_for
from app.schemas import Heatmap, Movers
from app.services import breadth, crypto, fx, market, popular
from app.services.memo import ttl_cache

router = APIRouter(prefix="/market", tags=["market"])


@ttl_cache(DAILY)
def _movers(session: Session, closing: bool) -> Movers:
    data = market.movers(session, closing=closing)
    return Movers(date=market.snapshot_date(session, closing), **data)


@ttl_cache(DAILY)
def _heatmap(
    session: Session, limit: int, country: str | None, sector: str | None, closing: bool
) -> Heatmap:
    if sector:
        date, tiles = market.heatmap_of(session, sector=sector, limit=limit, closing=closing)
        return Heatmap(
            date=date, size_basis="market_cap", cap_currency="EUR", group_by="country", tiles=tiles
        )
    if country and country != market.US_COUNTRY:
        date, tiles = market.heatmap_of(session, country=country, limit=limit, closing=closing)
        # Cryptocurrencies have no sector: one block.
        group_by = "none" if country == crypto.MARKET else "sector"
        return Heatmap(
            date=date, size_basis="market_cap", cap_currency="EUR", group_by=group_by, tiles=tiles
        )
    basis, tiles = market.heatmap(session, limit, closing)
    return Heatmap(date=market.snapshot_date(session, closing), size_basis=basis, tiles=tiles)


@router.get("/movers", dependencies=[cache_for(DAILY)])
def get_movers(session: SessionDep, closing: ClosingDep) -> Movers:
    """Biggest US gainers/losers of the last session (liquid stocks above 1 USD)."""
    return _movers(session, closing)


@router.get("/heatmap", dependencies=[cache_for(DAILY)])
def get_heatmap(
    session: SessionDep,
    closing: ClosingDep,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    country: Annotated[str | None, Query(max_length=64)] = None,
    sector: Annotated[str | None, Query(max_length=64)] = None,
) -> Heatmap:
    """The largest stocks of the last session, sized by market cap, colored by the day's move.

    Default: the US market, grouped by sector. `country`: that country's stocks, grouped by
    sector. `country=Crypto`: the largest cryptocurrencies, stablecoins aside, in one block.
    `sector`: that sector's stocks in every country, grouped by country (wins over `country`).
    Names are the catalog's (English), see /catalog/facets."""
    return _heatmap(session, limit, country or None, sector or None, closing)


class MacroQuoteOut(BaseModel):
    id: str
    symbol: str
    price: float
    change_percent: float | None
    as_of: dt.datetime
    currency: str | None
    kind: str  # "index" (rates, currencies and commodities too), "stock", "etf" or "crypto"
    opens: str  # symbol of the page a click opens: the ETF following an index, else itself
    name: str | None  # popular ones only
    label: str | None


@router.get("/macro", dependencies=[cache_for(LIVE)])
def get_macro(session: SessionDep) -> list[MacroQuoteOut]:
    """The market bar: indices, VIX, US 10-year rate, EUR/USD, gold, oil, and a changing choice of
    the most traded stocks, ETFs and cryptocurrencies (Yahoo, delayed up to ~15 minutes)."""
    return [
        MacroQuoteOut(**asdict(i.quote), kind=i.kind, opens=i.opens, name=i.name, label=i.label)
        for i in popular.bar(session)
    ]


# Pro mode's display currencies (amounts are computed in EUR, then shown at the latest rate).
DISPLAY_CURRENCIES = ("USD", "GBP", "CHF", "JPY", "CAD")


@router.get("/fx", dependencies=[cache_for(DAILY)])
def get_fx(session: SessionDep) -> dict[str, float]:
    """Latest stored rate (units for 1 EUR, ECB) of each display currency."""
    for currency in DISPLAY_CURRENCIES:
        try:
            fx.ensure_currency(session, currency)
        except Exception:  # shown in EUR until the daily job has the rate
            session.rollback()
    latest = (
        select(FxRate.currency, FxRate.rate)
        .distinct(FxRate.currency)
        .where(FxRate.currency.in_(DISPLAY_CURRENCIES))
        .order_by(FxRate.currency, FxRate.date.desc())
    )
    return {c: float(r) for c, r in session.execute(latest)}


class BreadthOut(BaseModel):
    date: dt.date | None
    advancing: int
    declining: int
    unchanged: int


class SectorMoveOut(BaseModel):
    sector: str
    etf: str
    changes: dict[str, float | None]


class StructureOut(BaseModel):
    breadth: BreadthOut
    sectors: list[SectorMoveOut]


@ttl_cache(DAILY)
def _structure(session: Session, settings, closing: bool) -> StructureOut:
    return StructureOut(
        breadth=BreadthOut(**asdict(breadth.breadth(session, closing))),
        sectors=[SectorMoveOut(**asdict(m)) for m in breadth.rotation(session, settings, closing)],
    )


@router.get("/structure", dependencies=[cache_for(DAILY)])
def get_structure(session: SessionDep, settings: SettingsDep, closing: ClosingDep) -> StructureOut:
    """Advancing/declining US stocks in the last session, and sector rotation (sector ETFs)."""
    return _structure(session, settings, closing)
