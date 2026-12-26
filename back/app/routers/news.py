"""News: the visitors' 5 sources (public), and each signed-in user's own choice."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth import CurrentUser
from app.limits import added_feeds, remote_searches
from app.models import Instrument, NewsPreference
from app.providers.rss import FeedError, UnsafeUrlError, check_address
from app.routers.deps import DAILY, NEWS, SessionDep, cache_for
from app.schemas import (
    CustomFeed,
    FeedCheckIn,
    NewsArticle,
    NewsCatalog,
    NewsFeed,
    NewsPreferences,
    NewsPreferencesIn,
    NewsSourceInfo,
    NewsStock,
    PersonalNews,
)
from app.services import news as news_service
from app.services.instruments import InvalidSymbolError, normalize_symbol

router = APIRouter(prefix="/news", tags=["news"])

MAX_STOCKS = 20
MAX_FEEDS = 10
MAX_URL = 500
MAX_NAME = 120


def _error(code: str, message: str, **params: object) -> HTTPException:
    return HTTPException(
        status.HTTP_400_BAD_REQUEST, {"code": code, "params": params, "message": message}
    )


@router.get("", dependencies=[cache_for(NEWS)])
async def news(limit: Annotated[int, Query(ge=1, le=15)] = 5) -> list[NewsFeed]:
    """5 fixed financial news sources, most recent articles first. Public, no login needed."""
    return await news_service.get_news(limit)


def _stock(symbol: str, session: SessionDep) -> tuple[str, str | None]:
    """The symbol and its company name. Not in the route itself: an async route that waits for the
    database holds everybody else up, whereas FastAPI runs this in a thread."""
    try:
        symbol = normalize_symbol(symbol)
    except InvalidSymbolError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid symbol") from None
    row = session.execute(select(Instrument.name).where(Instrument.symbol == symbol)).first()
    session.commit()  # gives the connection back while the feed is read
    if row is None and not remote_searches.take():  # made-up symbols, one after the other
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Data source unavailable, try again later")
    return symbol, row.name if row else None


@router.get("/stock/{symbol}", dependencies=[cache_for(NEWS)])
async def stock_news(
    stock: Annotated[tuple[str, str | None], Depends(_stock)],
    limit: Annotated[int, Query(ge=1, le=15)] = 6,
) -> list[NewsArticle]:
    """Latest headlines that name one stock (in English). Public, no login needed."""
    return await news_service.get_stock_news(*stock, limit)


@router.get("/catalog", dependencies=[cache_for(DAILY)])
def catalog() -> NewsCatalog:
    """Themes and newspapers a signed-in user can choose from."""
    return NewsCatalog(
        themes=list(news_service.THEMES),
        sources=[
            NewsSourceInfo(
                id=s.id,
                name=s.name,
                site_url=s.site_url,
                logo_url=news_service.logo_url(s.site_url),
                language=s.language,
                themes=s.themes,
                default=s.default,
            )
            for s in news_service.SOURCES
        ],
    )


def _preferences(session: Session, row: NewsPreference | None) -> NewsPreferences:
    if row is None:
        return NewsPreferences()
    names = dict(
        session.execute(
            select(Instrument.symbol, Instrument.name).where(Instrument.symbol.in_(row.symbols))
        ).all()
    ) if row.symbols else {}
    return NewsPreferences(
        themes=row.themes,
        sources=row.sources,
        stocks=[NewsStock(symbol=s, name=names.get(s)) for s in row.symbols],
        feeds=[CustomFeed(**f) for f in row.feeds],
    )


def _chosen(session: SessionDep, user_id: CurrentUser) -> tuple[NewsPreferences, bool]:
    """The user's choice, and whether they made one (in a thread: see _stock)."""
    row = session.get(NewsPreference, user_id)
    preferences = _preferences(session, row)
    session.commit()  # gives the connection back while the feeds are read
    return preferences, row is not None


@router.get("/mine")
async def mine(
    chosen: Annotated[tuple[NewsPreferences, bool], Depends(_chosen)],
    limit: Annotated[int, Query(ge=1, le=15)] = 15,
) -> PersonalNews:
    """The signed-in user's feed. Until they choose anything: the visitors' 5 sources."""
    preferences, personalised = chosen
    if not personalised:
        return PersonalNews(
            preferences=preferences,
            personalised=False,
            feeds=await news_service.get_news(limit),
        )
    choices = news_service.Choices(
        themes=preferences.themes,
        sources=preferences.sources,
        symbols=[(s.symbol, s.name) for s in preferences.stocks],
        feeds=[f.model_dump() for f in preferences.feeds],
    )
    return PersonalNews(
        preferences=preferences,
        personalised=True,
        feeds=await news_service.get_personal_news(choices, limit),
    )


def _may_add_feeds(user_id: CurrentUser) -> None:
    if seconds := added_feeds.wait(user_id):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            {"code": "too_many_requests", "params": {}, "message": "Too many requests: wait a minute"},
            headers={"Retry-After": str(seconds)},
        )


def _clean_feed(feed: CustomFeed) -> dict:
    url = feed.url.strip()
    if len(url) > MAX_URL:
        raise _error("invalid_url", "This is not a web address")
    try:
        check_address(url)
    except UnsafeUrlError as exc:
        raise _error(str(exc), "This address cannot be used") from None
    site = feed.site_url if feed.site_url and len(feed.site_url) <= MAX_URL else None
    if site:
        try:
            check_address(site)
        except UnsafeUrlError:
            site = None
    return {
        "url": url,
        "name": (feed.name.strip() or url)[:MAX_NAME],
        "site_url": site,
        "language": (feed.language or "")[:8] or None,
    }


@router.put("/preferences", dependencies=[Depends(_may_add_feeds)])
def save_preferences(
    body: NewsPreferencesIn, session: SessionDep, user_id: CurrentUser
) -> NewsPreferences:
    """Replace the user's choice. Unknown themes/newspapers are ignored, order is kept."""
    themes = [t for t in news_service.THEMES if t in body.themes]
    sources = [s.id for s in news_service.SOURCES if s.id in body.sources]

    symbols: list[str] = []
    for raw in body.symbols:
        try:
            symbol = normalize_symbol(raw)
        except InvalidSymbolError:
            raise _error("invalid_symbol", "Invalid symbol", symbol=raw[:32]) from None
        if symbol not in symbols:
            symbols.append(symbol)
    if len(symbols) > MAX_STOCKS:
        raise _error("too_many_news_stocks", "Too many stocks", max=MAX_STOCKS)

    feeds: list[dict] = []
    for feed in body.feeds:
        cleaned = _clean_feed(feed)
        if all(f["url"] != cleaned["url"] for f in feeds):
            feeds.append(cleaned)
    if len(feeds) > MAX_FEEDS:
        raise _error("too_many_feeds", "Too many feeds", max=MAX_FEEDS)

    values = {"themes": themes, "sources": sources, "symbols": symbols, "feeds": feeds}
    session.execute(
        insert(NewsPreference)
        .values(user_id=user_id, **values)
        .on_conflict_do_update(
            index_elements=["user_id"], set_={**values, "updated_at": func.now()}
        )
    )
    session.commit()
    return _preferences(session, session.get(NewsPreference, user_id, populate_existing=True))


@router.post("/feeds/check", dependencies=[Depends(_may_add_feeds)])
async def check_feed(body: FeedCheckIn, user_id: CurrentUser) -> CustomFeed:
    """Read an RSS/Atom address before adding it: its name, site and language."""
    url = body.url.strip()
    if not url.lower().startswith(("http://", "https://")):
        url = "https://" + url
    if len(url) > MAX_URL:
        raise _error("invalid_url", "This is not a web address")
    try:
        feed = await news_service.inspect_feed(url)
    except UnsafeUrlError as exc:
        raise _error(str(exc), "This address cannot be used") from None
    except FeedError:
        raise _error("feed_unreadable", "No RSS or Atom feed could be read at this address") from None
    if not feed.entries:
        raise _error("feed_unreadable", "No RSS or Atom feed could be read at this address")
    return CustomFeed(
        url=url,
        name=(feed.title or check_address(url).host)[:MAX_NAME],
        site_url=feed.link,
        language=feed.language,
    )
