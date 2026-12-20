from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Instrument, WatchlistItem
from app.schemas import Quote
from app.services import fx, live
from app.services.instruments import last_two


def watchlist_flags(session: Session, user_id: str | None, symbol: str) -> tuple[bool, bool]:
    """(followed, favorite) for this user and symbol. Always (False, False) when anonymous."""
    if user_id is None:
        return False, False
    row = session.execute(
        select(WatchlistItem.favorite).where(
            WatchlistItem.user_id == user_id, WatchlistItem.symbol == symbol
        )
    ).first()
    if row is None:
        return False, False
    return True, bool(row[0])


def build_quote(
    session: Session, instrument: Instrument, followed: bool, favorite: bool = False
) -> Quote:
    """Latest close in EUR and its change vs the previous session (also in EUR).

    `followed`: whether the instrument is in the current user's watchlist (False when anonymous).
    `favorite`: whether it is starred in that watchlist (always False when not followed).
    """
    rows = last_two(session, instrument.symbol)
    quote = Quote(
        symbol=instrument.symbol,
        name=instrument.name,
        exchange=instrument.exchange,
        currency=instrument.currency,
        type=instrument.type,
        date=None,
        close=None,
        close_local=None,
        change_percent=None,
        volume=None,
        followed=followed,
        favorite=followed and favorite,
    )
    if not rows:
        return quote

    latest = rows[0]
    previous = rows[1] if len(rows) > 1 else None
    converter = fx.Converter(session, instrument.currency, since=rows[-1].date)
    close = converter.to_eur(float(latest.close), latest.date)

    quote.date = latest.date
    quote.close = close
    quote.close_local = float(latest.close)
    quote.volume = latest.volume
    # In the quoting currency, like the live quotes and the market map.
    if previous is not None and previous.close:
        quote.change_percent = (float(latest.close) / float(previous.close) - 1) * 100
    return quote


def with_live(session: Session, instruments: list[Instrument], quotes: list[Quote]) -> list[Quote]:
    """The session in progress (or just closed) instead of the last stored close, like the stock
    page: Yahoo's intraday price, delayed up to ~15 minutes (cached; unchanged if Yahoo fails)."""
    found = live.quotes(session, instruments)
    for q in quotes:
        lq = found.get(q.symbol)
        if lq is None or lq.price_eur is None or (q.date and lq.session_date < q.date):
            continue
        if q.date != lq.session_date:
            q.volume = None  # the stored session's, not this one's
        q.volume = lq.volume if lq.volume is not None else q.volume
        q.date = lq.session_date
        q.close = lq.price_eur
        q.close_local = lq.price_local
        q.change_percent = lq.change_percent
    return quotes
