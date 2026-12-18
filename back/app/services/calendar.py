"""Pro mode's calendar: upcoming earnings and dividend dates (Yahoo), for the user's stocks and
the largest companies. Each company's dates are cached half a day in memory."""

import datetime as dt
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Instrument, WatchlistItem
from app.providers import yahoo
from app.services import catalog_browse, trading

TTL = dt.timedelta(hours=12)
HORIZON = dt.timedelta(days=90)
LARGEST = 20
MAX_WORKERS = 8

_cache: dict[str, tuple[dt.datetime, yahoo.Calendar | None]] = {}
_lock = threading.Lock()


@dataclass
class Event:
    date: dt.date
    kind: str  # earnings | ex_dividend | dividend
    symbol: str
    name: str | None
    mine: bool  # held, ordered or in the user's watchlist
    eps_estimate: float | None = None


def _fetch(symbol: str) -> yahoo.Calendar | None:
    now = dt.datetime.now(dt.UTC)
    with _lock:
        hit = _cache.get(symbol)
    if hit and now - hit[0] < TTL:
        return hit[1]
    try:
        value = yahoo.fetch_calendar(symbol)
    except Exception:  # a failing company (Yahoo error, odd data) must not break the calendar
        value = None
    with _lock:
        _cache[symbol] = (now, value)
    return value


def user_symbols(session: Session, user_id: str) -> set[str]:
    watched = session.scalars(select(WatchlistItem.symbol).where(WatchlistItem.user_id == user_id))
    return trading.held_symbols(session, user_id) | set(watched)


def events(session: Session, user_id: str) -> list[Event]:
    mine = user_symbols(session, user_id)
    largest = [r.symbol for r in catalog_browse.search(session, sort="market_cap", page=1).rows[:LARGEST]]
    symbols = sorted(mine | set(largest))
    names = dict(session.execute(select(Instrument.symbol, Instrument.name).where(Instrument.symbol.in_(symbols))).all())
    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
        calendars = dict(zip(symbols, pool.map(_fetch, symbols), strict=True))

    today = dt.date.today()
    out: list[Event] = []
    for symbol, cal in calendars.items():
        if cal is None:
            continue
        common = {"symbol": symbol, "name": names.get(symbol), "mine": symbol in mine}
        if cal.earnings:
            out.append(Event(cal.earnings[0], "earnings", eps_estimate=cal.eps_estimate, **common))
        if cal.ex_dividend:
            out.append(Event(cal.ex_dividend, "ex_dividend", **common))
        if cal.dividend:
            out.append(Event(cal.dividend, "dividend", **common))
    return sorted(
        (e for e in out if today <= e.date <= today + HORIZON), key=lambda e: (e.date, not e.mine, e.symbol)
    )
