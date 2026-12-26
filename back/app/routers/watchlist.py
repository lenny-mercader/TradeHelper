"""The signed-in user's watchlist. Every route requires a Clerk session."""

import datetime as dt

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert

from app.auth import CurrentUser
from app.models import Instrument, WatchlistItem
from app.routers.deps import ClosingDep, SessionDep, SettingsDep, load_instrument
from app.schemas import Quote, WatchFigures
from app.services import watch_figures
from app.services.instruments import normalize_symbol
from app.services.profile import user_settings
from app.services.quotes import build_quote, with_live

router = APIRouter(prefix="/watchlist", tags=["watchlist"])

MAX_FAVORITES = 5
MAX_FOLLOWED = 500  # each followed stock is refreshed by the daily jobs


@router.get("")
def list_watchlist(session: SessionDep, user_id: CurrentUser, closing: ClosingDep) -> list[Quote]:
    rows = session.execute(
        select(Instrument, WatchlistItem.favorite)
        .join(WatchlistItem, WatchlistItem.symbol == Instrument.symbol)
        .where(WatchlistItem.user_id == user_id)
        .order_by(Instrument.symbol)
    ).all()
    quotes = [build_quote(session, i, followed=True, favorite=fav) for i, fav in rows]
    return with_live(session, [i for i, _ in rows], quotes, closing)


@router.get("/figures")
def list_figures(session: SessionDep, user_id: CurrentUser, closing: ClosingDep) -> list[WatchFigures]:
    """The advanced table's columns: apart from the prices above, which are asked for every 3 minutes."""
    symbols = session.scalars(
        select(WatchlistItem.symbol).where(WatchlistItem.user_id == user_id).order_by(WatchlistItem.symbol)
    ).all()
    return watch_figures.load(session, tuple(symbols), closing)


@router.post("/{symbol}")
def follow(symbol: str, session: SessionDep, settings: SettingsDep, user_id: CurrentUser) -> Quote:
    instrument = load_instrument(session, settings, symbol)
    user_settings(session, user_id, lock=True)  # two at once: counted one after the other
    count = session.scalar(
        select(func.count()).select_from(WatchlistItem).where(WatchlistItem.user_id == user_id)
    )
    if count >= MAX_FOLLOWED:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            {
                "code": "too_many_followed",
                "params": {"max": MAX_FOLLOWED},
                "message": f"At most {MAX_FOLLOWED} followed stocks",
            },
        )
    session.execute(
        insert(WatchlistItem)
        .values(user_id=user_id, symbol=instrument.symbol)
        .on_conflict_do_nothing(index_elements=["user_id", "symbol"])
    )
    session.commit()
    return build_quote(session, instrument, followed=True)


@router.delete("/{symbol}", status_code=status.HTTP_204_NO_CONTENT)
def unfollow(symbol: str, session: SessionDep, user_id: CurrentUser) -> None:
    session.execute(
        delete(WatchlistItem).where(
            WatchlistItem.user_id == user_id, WatchlistItem.symbol == normalize_symbol(symbol)
        )
    )
    session.commit()


@router.post("/{symbol}/favorite")
def favorite(symbol: str, session: SessionDep, user_id: CurrentUser) -> Quote:
    """Star a followed stock (max 5 per user: unstar one to free a slot)."""
    symbol = normalize_symbol(symbol)
    row = session.get(WatchlistItem, (user_id, symbol))
    if row is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            {"code": "not_followed", "params": {}, "message": "This stock is not followed"},
        )
    if not row.favorite:
        user_settings(session, user_id, lock=True)
        count = session.scalar(
            select(func.count())
            .select_from(WatchlistItem)
            .where(WatchlistItem.user_id == user_id, WatchlistItem.favorite)
        )
        if count >= MAX_FAVORITES:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                {
                    "code": "too_many_favorites",
                    "params": {"max": MAX_FAVORITES},
                    "message": f"At most {MAX_FAVORITES} favorites: unstar one first",
                },
            )
        row.favorite = True
        row.favorited_at = dt.datetime.now(dt.UTC)
        session.commit()
    instrument = session.get(Instrument, symbol)
    assert instrument is not None  # the foreign key guarantees it
    return build_quote(session, instrument, followed=True, favorite=True)


@router.delete("/{symbol}/favorite")
def unfavorite(symbol: str, session: SessionDep, user_id: CurrentUser) -> Quote:
    symbol = normalize_symbol(symbol)
    session.execute(
        update(WatchlistItem)
        .where(WatchlistItem.user_id == user_id, WatchlistItem.symbol == symbol)
        .values(favorite=False, favorited_at=None)
    )
    session.commit()
    instrument = session.get(Instrument, symbol)
    if instrument is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            {"code": "not_followed", "params": {}, "message": "This stock is not followed"},
        )
    return build_quote(session, instrument, followed=True, favorite=False)
