"""Intraday prices (Yahoo, delayed up to ~15 minutes), cached in memory.

Nothing is stored in the database: prices change every minute and the free Neon database would
stay awake (and spend its compute hours) for values that are stale minutes later. The daily
bars stay the reference for history, performance and order fills.
"""

import datetime as dt
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import DailyPrice, Instrument
from app.providers import yahoo
from app.providers.common import ProviderError
from app.services import fx

CACHE_TTL = dt.timedelta(minutes=3)
FAILURE_TTL = dt.timedelta(minutes=2)  # don't hammer Yahoo when it refuses or blocks us
MAX_WORKERS = 8
# Yahoo's delay (up to ~15 min) plus our cache: a price this recent means the market is open.
RECENT = dt.timedelta(minutes=20)


@dataclass
class LiveQuote:
    symbol: str
    price_local: float
    price_eur: float | None
    currency: str | None
    # vs the previous session's close, both in EUR (each at its own day's rate), like Quote.
    change_percent: float | None
    as_of: dt.datetime
    session_date: dt.date
    volume: int | None = None

    @property
    def is_recent(self) -> bool:
        """Traded within the last ~20 minutes: the market is open (or just closed)."""
        return dt.datetime.now(dt.UTC) - self.as_of < RECENT


# {symbol: (fetched_at, Intraday or None on failure)}
_cache: dict[str, tuple[dt.datetime, yahoo.Intraday | None]] = {}
_lock = threading.Lock()


def _cached(symbol: str, now: dt.datetime) -> tuple[bool, yahoo.Intraday | None]:
    with _lock:
        entry = _cache.get(symbol)
    if entry is None:
        return False, None
    fetched_at, value = entry
    ttl = CACHE_TTL if value is not None else FAILURE_TTL
    return now - fetched_at < ttl, value


def _fetch(symbol: str) -> yahoo.Intraday | None:
    try:
        value = yahoo.fetch_intraday(symbol)
    except ProviderError:
        value = None
    with _lock:
        _cache[symbol] = (dt.datetime.now(dt.UTC), value)
    return value


def _intraday(symbols: list[str]) -> dict[str, yahoo.Intraday | None]:
    """Cached values, fetching the stale ones concurrently (network only, no database)."""
    now = dt.datetime.now(dt.UTC)
    out: dict[str, yahoo.Intraday | None] = {}
    stale: list[str] = []
    for symbol in symbols:
        fresh, value = _cached(symbol, now)
        if fresh:
            out[symbol] = value
        else:
            stale.append(symbol)
    if stale:
        with ThreadPoolExecutor(max_workers=min(MAX_WORKERS, len(stale))) as pool:
            out.update(zip(stale, pool.map(_fetch, stale), strict=True))
    return out


def quotes(session: Session, instruments: list[Instrument]) -> dict[str, LiveQuote]:
    """Latest price of each instrument's current (or last) session; failures are left out.

    The stored bar of that session, if any, may be a partial one (Yahoo's daily history includes
    the session in progress, frozen when it was loaded): the live price supersedes it. Once the
    session is over, both are the official close.
    """
    by_symbol = {i.symbol: i for i in instruments}
    out: dict[str, LiveQuote] = {}
    for symbol, intraday in _intraday(list(by_symbol)).items():
        if intraday is None:
            continue
        instrument = by_symbol[symbol]
        previous = session.scalar(
            select(DailyPrice)
            .where(DailyPrice.symbol == symbol, DailyPrice.date < intraday.session_date)
            .order_by(DailyPrice.date.desc())
            .limit(1)
        )
        newer_stored = session.scalar(
            select(DailyPrice.date)
            .where(DailyPrice.symbol == symbol, DailyPrice.date > intraday.session_date)
            .limit(1)
        )
        if newer_stored is not None:
            continue  # Yahoo is behind the stored bars (stale metadata): ignore it
        currency = instrument.currency or intraday.currency
        converter = fx.Converter(session, currency)
        price_eur = converter.to_eur(float(intraday.price), intraday.session_date)
        # Yahoo's previous close is the session right before, even when the stored bars lag
        # behind (missed nightly runs); the last stored close is only a fallback.
        if intraday.previous_close is not None:
            prev_local = float(intraday.previous_close)
        elif previous is not None:
            prev_local = float(previous.close)
        else:
            prev_local = None
        price_local = float(intraday.price)
        out[symbol] = LiveQuote(
            symbol=symbol,
            price_local=float(intraday.price),
            price_eur=price_eur,
            currency=currency,
            # In the quoting currency, like brokers and the market map (no exchange-rate effect).
            change_percent=(price_local / prev_local - 1) * 100 if prev_local else None,
            as_of=intraday.as_of,
            session_date=intraday.session_date,
            volume=intraday.volume,
        )
    return out


def quote(session: Session, instrument: Instrument) -> LiveQuote | None:
    return quotes(session, [instrument]).get(instrument.symbol)


# The pro mode's market bar: main indices, volatility, rates, currencies, commodities, bitcoin.
# (id shown by the site, Yahoo symbol)
MACRO = [
    ("sp500", "^GSPC"),
    ("nasdaq", "^IXIC"),
    ("cac40", "^FCHI"),
    ("stoxx50", "^STOXX50E"),
    ("nikkei", "^N225"),
    ("vix", "^VIX"),
    ("us10y", "^TNX"),
    ("eurusd", "EURUSD=X"),
    ("gold", "GC=F"),
    ("oil", "BZ=F"),
    ("bitcoin", "BTC-USD"),
]


@dataclass
class MacroQuote:
    id: str
    symbol: str
    price: float  # in the instrument's own unit (points, %, USD…)
    change_percent: float | None  # vs the previous session's close
    as_of: dt.datetime


def macro() -> list[MacroQuote]:
    """Delayed prices of the market bar (cached like the other live quotes); missing ones skipped."""
    data = _intraday([symbol for _, symbol in MACRO])
    out = []
    for id_, symbol in MACRO:
        q = data.get(symbol)
        if q is None:
            continue
        prev = q.previous_close
        change = float(q.price / prev - 1) * 100 if prev else None
        out.append(MacroQuote(id_, symbol, float(q.price), change, q.as_of))
    return out
