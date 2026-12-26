from typing import Annotated

from fastapi import APIRouter, Query, Response
from sqlalchemy import case, func, or_, select

from app import limits
from app.models import Instrument
from app.providers import yahoo
from app.providers.common import ProviderError
from app.routers.deps import SEARCH, SessionDep, shared_cache
from app.schemas import SearchResult

router = APIRouter(tags=["search"])

LOCAL_LIMIT = 8
TOTAL_LIMIT = 15


def _like_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get("/search")
def search(
    session: SessionDep,
    response: Response,
    q: Annotated[str, Query(min_length=1, max_length=64)],
) -> list[SearchResult]:
    """Known instruments first (US catalog + already opened), then Yahoo for the rest of the world."""
    query = q.strip()
    upper = query.upper()
    pattern = _like_escape(query)
    local = session.scalars(
        select(Instrument)
        .where(
            or_(
                Instrument.symbol.ilike(f"{_like_escape(upper)}%", escape="\\"),
                Instrument.name.ilike(f"%{pattern}%", escape="\\"),
            )
        )
        .order_by(
            # Exact ticker (on any exchange), ticker prefix, name prefix, a word of the name, anything
            # else. ETFs have so many tickers that theirs come after the companies' names.
            case(
                (Instrument.symbol == upper, 0),
                (Instrument.symbol.ilike(f"{pattern}.%", escape="\\"), 1),
                (Instrument.symbol.ilike(f"{pattern}%", escape="\\") & Instrument.type.is_distinct_from("ETF"), 1),
                (Instrument.name.ilike(f"{pattern}%", escape="\\"), 2),
                (Instrument.name.ilike(f"% {pattern}%", escape="\\"), 3),
                else_=4,
            ),
            # Among equals, prefer stocks over ETFs, then shorter names (usually the main listing).
            case((Instrument.type == "ETF", 1), else_=0),
            func.length(Instrument.name),
        )
        .limit(LOCAL_LIMIT)
    ).all()
    results = [
        SearchResult(symbol=i.symbol, name=i.name, exchange=i.exchange, type=i.type) for i in local
    ]

    try:
        if not limits.remote_searches.take():
            raise ProviderError("too many searches")
        remote = yahoo.search(query)
        shared_cache(response, SEARCH)  # not when Yahoo failed: the next try may get more
    except ProviderError:
        remote = []  # Yahoo blocked, down or asked too much: local results only
    seen = {r.symbol for r in results}
    for item in remote:
        if item["symbol"] not in seen and len(results) < TOTAL_LIMIT:
            results.append(SearchResult(**item))
            seen.add(item["symbol"])
    return results
