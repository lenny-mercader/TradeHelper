"""Browsing the full US catalog plus already-opened international instruments. Public."""

from typing import Annotated, Literal

from fastapi import APIRouter, Query
from sqlalchemy.orm import Session

from app.routers.deps import DAILY, SessionDep, cache_for
from app.schemas import CatalogFacets, CatalogPage, CatalogRow
from app.services import catalog_browse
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
    q: Annotated[str | None, Query(max_length=64)] = None,
    country: Annotated[list[str] | None, Query()] = None,
    sector: Annotated[str | None, Query()] = None,
    min_change: Annotated[float | None, Query()] = None,
    max_change: Annotated[float | None, Query()] = None,
    sort: Annotated[Literal["change", "market_cap", "name"], Query()] = "market_cap",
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
        sort=sort,
        descending=order == "desc",
        page=page,
    )


@router.get("/facets", dependencies=[cache_for(DAILY)])
def get_facets(session: SessionDep) -> CatalogFacets:
    """Countries/sectors actually present, to build the filter checkboxes from real data."""
    return _facets(session)
