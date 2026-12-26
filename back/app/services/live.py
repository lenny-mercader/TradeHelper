"""The latest price of each stock, the same everywhere on the site (Yahoo, delayed up to ~15
minutes, cached in memory): the session in progress, or its official close once it is over. The
stored daily bars may lag behind it: one loaded during a session keeps that moment's price until
the next job.

With `closing` (the visitor prefers closes, see routers/deps.closing), a session in progress is
left out: the price is the previous close. Cryptocurrencies never close, theirs stays live.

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
from app.services import crypto, fx

CACHE_TTL = dt.timedelta(minutes=3)
FAILURE_TTL = dt.timedelta(minutes=2)  # don't hammer Yahoo when it refuses or blocks us
MAX_WORKERS = 8
# Yahoo's delay (up to ~15 min) plus our cache: until then, the last price may not be the close.
DELAY = dt.timedelta(minutes=20)
# No trade for this long during the usual hours: a half day or a holiday (longer than the lunch
# break in Tokyo or Hong Kong).
QUIET = dt.timedelta(hours=2)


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
    # The day's bar so far, in the stock's currency.
    open_local: float | None = None
    high_local: float | None = None
    low_local: float | None = None
    # The price is one of a session still trading, not a close.
    in_session: bool = False
    # Its market trades right now, whatever price is given.
    market_open: bool = False


# {symbol: (fetched_at, Intraday or None on failure)}
_cache: dict[str, tuple[dt.datetime, yahoo.Intraday | None]] = {}
_lock = threading.Lock()
MAX_CACHED = 5000  # symbols: the oldest leave
# Requests waiting for Yahoo at once: when it is slow, the rest of the site must keep threads to answer.
_slots = threading.BoundedSemaphore(16)
SLOT_WAIT = 3  # seconds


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
        _cache.pop(symbol, None)
        _cache[symbol] = (dt.datetime.now(dt.UTC), value)
        while len(_cache) > MAX_CACHED:
            _cache.pop(next(iter(_cache)))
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
    if stale and _slots.acquire(timeout=SLOT_WAIT):  # otherwise the stored bars stand
        try:
            with ThreadPoolExecutor(max_workers=min(MAX_WORKERS, len(stale))) as pool:
                out.update(zip(stale, pool.map(_fetch, stale), strict=True))
        finally:
            _slots.release()
    return out


def in_session(q: yahoo.Intraday, now: dt.datetime) -> bool:
    """Whether this price is one of a session still trading, rather than its close."""
    if now - q.as_of > QUIET:
        return False
    if q.opens_at is None or q.closes_at is None:
        return now - q.as_of < DELAY
    return q.opens_at <= q.as_of < q.closes_at and now < q.closes_at + DELAY


def quotes(session: Session, instruments: list[Instrument], closing: bool = False) -> dict[str, LiveQuote]:
    """Latest price of each instrument; failures are left out (the stored bars then stand).

    The stored bar of that session, if any, may be a partial one (Yahoo's daily history includes
    the session in progress, frozen when it was loaded): this price supersedes it, see with_last.
    """
    now = dt.datetime.now(dt.UTC)
    by_symbol = {i.symbol: i for i in instruments}
    out: dict[str, LiveQuote] = {}
    for symbol, intraday in _intraday(list(by_symbol)).items():
        if intraday is None:
            continue
        instrument = by_symbol[symbol]
        before = session.scalars(
            select(DailyPrice)
            .where(DailyPrice.symbol == symbol, DailyPrice.date < intraday.session_date)
            .order_by(DailyPrice.date.desc())
            .limit(2)
        ).all()
        previous = before[0] if before else None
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
        trading = in_session(intraday, now)
        if closing and trading and instrument.type != crypto.TYPE:
            if previous is None or prev_local is None:
                continue
            # Stored bars from before a split, or some sessions behind: no change rather than a wrong one.
            same = abs(float(previous.close) / prev_local - 1) < 0.05
            earlier = float(before[1].close) if same and len(before) > 1 else None
            out[symbol] = LiveQuote(
                symbol=symbol,
                price_local=prev_local,
                price_eur=converter.to_eur(prev_local, previous.date),
                currency=currency,
                change_percent=(prev_local / earlier - 1) * 100 if earlier else None,
                as_of=intraday.as_of,
                session_date=previous.date,
                volume=previous.volume,
                open_local=float(previous.open or prev_local),
                high_local=max(float(previous.high or prev_local), prev_local),
                low_local=min(float(previous.low or prev_local), prev_local),
                market_open=True,
            )
            continue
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
            open_local=float(intraday.open) if intraday.open is not None else price_local,
            high_local=max(float(intraday.high or price_local), price_local),
            low_local=min(float(intraday.low or price_local), price_local),
            in_session=trading,
            market_open=trading,
        )
    return out


def quote(session: Session, instrument: Instrument, closing: bool = False) -> LiveQuote | None:
    return quotes(session, [instrument], closing).get(instrument.symbol)


def with_last(points: list[tuple[dt.date, float]], q: LiveQuote | None) -> list[tuple[dt.date, float]]:
    """Daily closes in EUR (ascending) ending with this price: it replaces its session's stored
    close, and drops a later one (the session in progress, when closes are preferred)."""
    if q is None or q.price_eur is None:
        return points
    return [*(p for p in points if p[0] < q.session_date), (q.session_date, q.price_eur)]


# The pro mode's market bar: main indices, volatility, rates, currencies, commodities, bitcoin.
# (id shown by the site, Yahoo symbol, what a click opens: the ETF that follows it, as an index cannot
# be bought; volatility, rates and currencies only have funds that follow them loosely)
MACRO = [
    ("sp500", "^GSPC", "SPY"),
    ("nasdaq", "^IXIC", "ONEQ"),  # the Nasdaq Composite, not the Nasdaq-100 (QQQ)
    ("cac40", "^FCHI", "CAC.PA"),
    ("stoxx50", "^STOXX50E", "EXW1.DE"),
    ("nikkei", "^N225", "XDJP.DE"),
    ("vix", "^VIX", "VIXY"),
    ("us10y", "^TNX", "IEF"),
    ("eurusd", "EURUSD=X", "FXE"),
    ("gold", "GC=F", "GLD"),
    ("oil", "BZ=F", "BNO"),
    ("bitcoin", "BTC-USD", "BTC-USD"),
]


@dataclass
class MacroQuote:
    id: str
    symbol: str
    price: float  # in the instrument's own unit (points, %, USD…)
    change_percent: float | None  # vs the previous session's close
    as_of: dt.datetime
    currency: str | None = None


def raw_quotes(items: list[tuple[str, str]]) -> list[MacroQuote]:
    """Delayed prices of these (id, Yahoo symbol), for the market bar (cached like the other live
    quotes, no database); missing ones skipped."""
    data = _intraday(list(dict.fromkeys(symbol for _, symbol in items)))
    out = []
    for id_, symbol in items:
        q = data.get(symbol)
        if q is None:
            continue
        prev = q.previous_close
        change = float(q.price / prev - 1) * 100 if prev else None
        out.append(MacroQuote(id_, symbol, float(q.price), change, q.as_of, q.currency))
    return out
