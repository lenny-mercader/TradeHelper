"""Browsing the stocks (US catalogue, large stocks outside the US, opened ones), the
ETFs and the cryptocurrencies. Public."""

from typing import Annotated, Literal

from fastapi import APIRouter, Query
from sqlalchemy.orm import Session

from app.routers.deps import DAILY, ClosingDep, SessionDep, cache_for
from app.schemas import (
    CatalogFacets,
    CatalogPage,
    CatalogRow,
    CryptoCatalog,
    CryptoRow,
    EtfCatalog,
    EtfRow,
    ExchangeCount,
)
from app.services import catalog_browse, etf
from app.services.memo import ttl_cache

router = APIRouter(prefix="/catalog", tags=["catalog"])


@ttl_cache(DAILY, maxsize=256)
def _catalog(session: Session, **filters) -> CatalogPage:
    page = filters["page"]
    result = catalog_browse.search(session, **filters)
    return CatalogPage(
        rows=[CatalogRow(**vars(r)) for r in result.rows],
        total=result.total,
        page=page,
        page_size=catalog_browse.PAGE_SIZE,
    )


@ttl_cache(DAILY)
def _facets(session: Session) -> CatalogFacets:
    return CatalogFacets(**catalog_browse.facets(session))


@router.get("", dependencies=[cache_for(DAILY)])
def get_catalog(
    session: SessionDep,
    closing: ClosingDep,
    q: Annotated[str | None, Query(max_length=64)] = None,
    country: Annotated[list[str] | None, Query(max_length=100)] = None,
    sector: Annotated[str | None, Query(max_length=64)] = None,
    min_change: Annotated[float | None, Query()] = None,
    max_change: Annotated[float | None, Query()] = None,
    min_cap: Annotated[float | None, Query()] = None,
    max_cap: Annotated[float | None, Query()] = None,
    min_pe: Annotated[float | None, Query()] = None,
    max_pe: Annotated[float | None, Query()] = None,
    max_from_high: Annotated[float | None, Query(ge=0)] = None,
    min_rel_volume: Annotated[float | None, Query(ge=0)] = None,
    sort: Annotated[Literal["change", "market_cap", "name", "from_high", "rel_volume"], Query()] = "market_cap",
    order: Annotated[Literal["asc", "desc"], Query()] = "desc",
    page: Annotated[int, Query(ge=1)] = 1,
) -> CatalogPage:
    return _catalog(
        session,
        q=q,
        countries=country,
        sector=sector,
        min_change=min_change,
        max_change=max_change,
        min_cap=min_cap,
        max_cap=max_cap,
        min_pe=min_pe,
        max_pe=max_pe,
        max_from_high=max_from_high,
        min_rel_volume=min_rel_volume,
        sort=sort,
        descending=order == "desc",
        page=page,
        closing=closing,
    )


@router.get("/facets", dependencies=[cache_for(DAILY)])
def get_facets(session: SessionDep) -> CatalogFacets:
    """Countries/sectors actually present, to build the filter checkboxes from real data."""
    return _facets(session)


@ttl_cache(DAILY, maxsize=64)
def _crypto(session: Session, **filters) -> CryptoCatalog:
    result = catalog_browse.crypto_search(session, **filters)
    return CryptoCatalog(
        rows=[CryptoRow(**vars(r)) for r in result.rows],
        total=result.total,
        page=filters["page"],
        page_size=catalog_browse.PAGE_SIZE,
        date=result.date,
    )


@router.get("/crypto", dependencies=[cache_for(DAILY)])
def get_crypto_catalog(
    session: SessionDep,
    q: Annotated[str | None, Query(max_length=64)] = None,
    hide_pegged: bool = False,
    sort: Annotated[Literal["rank", "change", "name", "volume"], Query()] = "rank",
    order: Annotated[Literal["asc", "desc"], Query()] = "asc",
    page: Annotated[int, Query(ge=1)] = 1,
) -> CryptoCatalog:
    """The largest cryptocurrencies (crypto job), by market cap rank unless sorted otherwise.
    `hide_pegged` leaves out stablecoins and wrapped or staked copies of other coins."""
    return _crypto(
        session, q=q, hide_pegged=hide_pegged, sort=sort, descending=order == "desc", page=page
    )


@ttl_cache(DAILY, maxsize=256)
def _etfs(session: Session, **filters) -> EtfCatalog:
    result = etf.search(session, **filters)
    return EtfCatalog(
        rows=[EtfRow(**vars(r)) for r in result.rows],
        total=result.total,
        page=filters["page"],
        page_size=etf.PAGE_SIZE,
    )


@ttl_cache(DAILY, keep=bool)
def _etf_exchanges(session: Session) -> list[ExchangeCount]:
    return [ExchangeCount(exchange=code, count=n) for code, n in etf.exchange_counts(session)]


@router.get("/etf", dependencies=[cache_for(DAILY)])
def get_etf_catalog(
    session: SessionDep,
    q: Annotated[str | None, Query(max_length=64)] = None,
    exchange: Annotated[list[str] | None, Query(max_length=30)] = None,
    hide_leveraged: bool = False,
    max_fee: Annotated[float | None, Query(ge=0)] = None,
    min_yield: Annotated[float | None, Query(ge=0)] = None,
    sort: Annotated[Literal["turnover", "name", "change", "fee", "year", "yield"], Query()] = "turnover",
    order: Annotated[Literal["asc", "desc"], Query()] = "desc",
    page: Annotated[int, Query(ge=1)] = 1,
) -> EtfCatalog:
    """ETFs of the European and US exchanges (etf job), the most traded first unless sorted
    otherwise. One row per listing: a fund on three exchanges has three."""
    return _etfs(
        session,
        q=q,
        exchanges=sorted(exchange) if exchange else None,
        hide_leveraged=hide_leveraged,
        max_fee=max_fee,
        min_yield=min_yield,
        sort=sort,
        descending=order == "desc",
        page=page,
    )


@router.get("/etf/exchanges", dependencies=[cache_for(DAILY)])
def get_etf_exchanges(session: SessionDep) -> list[ExchangeCount]:
    """The exchanges to filter by, and how many ETFs each lists."""
    return _etf_exchanges(session)
