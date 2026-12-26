"""Pro mode's calendar: upcoming earnings and dividend dates (Yahoo).

Yahoo's calendar call fails from the web server's host, so the daily job (GitHub Actions)
fetches the dates of the largest companies and of every stock someone holds, orders or watches,
and stores them on the instrument; the API only reads them.
"""

import datetime as dt
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Instrument, Order, Portfolio, WatchlistItem
from app.providers import yahoo
from app.services import catalog_browse

REFRESH_AFTER = dt.timedelta(hours=12)
HORIZON = dt.timedelta(days=90)
LARGEST = 20
MAX_WORKERS = 8


@dataclass
class Event:
    date: dt.date
    kind: str  # earnings | ex_dividend | dividend | fed | ecb (rate decisions: no symbol)
    symbol: str
    name: str | None
    mine: bool  # held, ordered or in the user's watchlist
    eps_estimate: float | None = None
    currency: str | None = None  # the stock's (the EPS estimate is in it)


def _largest(session: Session) -> list[str]:
    return [r.symbol for r in catalog_browse.search(session, sort="market_cap", page=1).rows[:LARGEST]]


def _fetch(symbol: str) -> dict | None:
    try:
        cal = yahoo.fetch_calendar(symbol)
    except Exception:  # a failing company (Yahoo error, odd data) must not stop the others
        return None
    data = asdict(cal)
    data["earnings"] = [d.isoformat() for d in cal.earnings]
    for key in ("ex_dividend", "dividend"):
        data[key] = data[key].isoformat() if data[key] else None
    return data


def refresh(session: Session) -> str:
    """Daily job step: fetch the dates not refreshed in the last 12 hours."""
    traded = select(Order.symbol).distinct()
    watched = select(WatchlistItem.symbol).distinct()
    wanted = set(_largest(session)) | set(session.scalars(traded)) | set(session.scalars(watched))
    stale_before = dt.datetime.now(dt.UTC) - REFRESH_AFTER
    instruments = session.scalars(
        select(Instrument).where(
            Instrument.symbol.in_(wanted),
            or_(Instrument.calendar_at.is_(None), Instrument.calendar_at < stale_before),
        )
    ).all()
    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
        fetched = list(pool.map(_fetch, [i.symbol for i in instruments]))
    now = dt.datetime.now(dt.UTC)
    ok = 0
    for instrument, data in zip(instruments, fetched, strict=True):
        if data is not None:
            instrument.calendar = data
            instrument.calendar_at = now
            ok += 1
    session.commit()
    return f"{ok}/{len(instruments)} calendars refreshed ({len(wanted)} wanted)"


def user_symbols(session: Session, user_id: str) -> set[str]:
    watched = session.scalars(select(WatchlistItem.symbol).where(WatchlistItem.user_id == user_id))
    traded = session.scalars(
        select(Order.symbol)
        .join(Portfolio, Portfolio.id == Order.portfolio_id)
        .where(Portfolio.user_id == user_id, Order.status.in_(("pending", "filled")))
    )
    return set(watched) | set(traded)


# Rate decision days (the last day of each meeting), from the official calendars: Federal Reserve
# (federalreserve.gov/monetarypolicy/fomccalendars.htm, updated 2026-12-09; the October 2027
# meeting is a strategy meeting, without a decision) and ECB (ecb.europa.eu/press/calendars/mgcgc).
# To extend each year once they publish the next one.
RATE_DECISIONS = {
    "fed": ["2027-01-27", "2027-03-17", "2027-04-28", "2027-06-09", "2027-07-28", "2027-09-15", "2027-11-17"],
    "ecb": ["2027-02-04", "2027-03-18", "2027-04-29", "2027-06-10", "2027-07-22", "2027-09-09", "2027-10-28", "2027-12-16"],
}


def events(session: Session, user_id: str) -> list[Event]:
    mine = user_symbols(session, user_id)
    symbols = mine | set(_largest(session))
    today = dt.date.today()
    out: list[Event] = []
    for symbol, name, cal, currency in session.execute(
        select(Instrument.symbol, Instrument.name, Instrument.calendar, Instrument.currency).where(
            Instrument.symbol.in_(symbols), Instrument.calendar.is_not(None)
        )
    ):
        common = {"symbol": symbol, "name": name, "mine": symbol in mine, "currency": currency}
        if cal.get("earnings"):
            out.append(
                Event(dt.date.fromisoformat(cal["earnings"][0]), "earnings", eps_estimate=cal.get("eps_estimate"), **common)
            )
        for kind in ("ex_dividend", "dividend"):
            if cal.get(kind):
                out.append(Event(dt.date.fromisoformat(cal[kind]), kind, **common))
    for kind, days in RATE_DECISIONS.items():
        out.extend(Event(dt.date.fromisoformat(d), kind, "", None, False) for d in days)
    # Rate decisions first on their day, then the user's stocks.
    return sorted(
        (e for e in out if today <= e.date <= today + HORIZON),
        key=lambda e: (e.date, e.symbol != "", not e.mine, e.symbol),
    )
