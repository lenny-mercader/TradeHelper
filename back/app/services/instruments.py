"""Instruments are loaded on demand: full history the first time, then at most one update per day."""

import datetime as dt
import re
import threading
import time
from dataclasses import dataclass

from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import limits
from app.config import Settings
from app.models import DailyPrice, Instrument
from app.providers import yahoo
from app.providers.common import Bar, NotFoundError, ProviderError
from app.providers.massive import MassiveClient
from app.schemas import InstrumentProfile, OtherListing, Vix
from app.services import fx
from app.services.live import LiveQuote
from app.services.upsert import PRICE_COLUMNS, upsert

SYMBOL_RE = re.compile(r"^[A-Z0-9.\-^=&]{1,32}$")

# Massive free tier serves 2 years of daily history.
MASSIVE_HISTORY = dt.timedelta(days=730)

# One load of a given stock at a time: its page asks for several things at once.
_loading = [threading.Lock() for _ in range(64)]
# Loads at the same time: the others wait a little, then are refused, so that a slow Yahoo never
# occupies every thread of the server.
_slots = threading.BoundedSemaphore(8)
SLOT_WAIT = 10
# What Yahoo did not know or give is not asked again right away. {what: until when}
RETRY_AFTER = 600
_failed: dict[str, float] = {}


def _remember_failure(what: str) -> None:
    if len(_failed) >= 5000:
        _failed.clear()
    _failed[what] = time.monotonic() + RETRY_AFTER


def _failed_lately(what: str) -> bool:
    return time.monotonic() < _failed.get(what, 0)


class InvalidSymbolError(ValueError):
    pass


def normalize_symbol(symbol: str) -> str:
    symbol = symbol.strip().upper()
    if not SYMBOL_RE.match(symbol):
        raise InvalidSymbolError(symbol)
    return symbol


def save_bars(session: Session, bars: list[Bar]) -> None:
    # `transactions` (Massive only) has nowhere to go on DailyPrice; UsSnapshot.save keeps it.
    rows = [{k: v for k, v in bar.items() if k != "transactions"} for bar in bars]
    upsert(session, DailyPrice, rows, ("symbol", "date"), PRICE_COLUMNS)


def _fetch(
    instrument: Instrument | None, symbol: str, start: dt.date, settings: Settings, patient: bool
) -> tuple[list[Bar], yahoo.History | None]:
    """Yahoo first (worldwide, 5 years); Massive as fallback for US-listed symbols."""
    try:
        history = yahoo.fetch_history(symbol, start)
        return history.bars, history
    except ProviderError as yahoo_error:
        if not (instrument and instrument.is_us):
            raise
        today = dt.date.today()
        massive_start = max(start, today - MASSIVE_HISTORY)
        try:
            with MassiveClient(settings.massive_api_key) as massive:
                massive.patient = patient
                return massive.daily_range(symbol, massive_start, today), None
        except ProviderError:
            raise yahoo_error from None


def _up_to_date(instrument: Instrument | None) -> bool:
    return bool(
        instrument and instrument.history_loaded_at and instrument.history_checked_on == dt.date.today()
    )


def ensure_loaded(
    session: Session, settings: Settings, symbol: str, *, visited: bool = False, patient: bool = False
) -> Instrument:
    """Return the instrument with its history loaded and updated today.

    Raises NotFoundError for unknown symbols and ProviderError when every source failed
    (only if nothing is stored yet: stale data is better than no data).

    `visited`: asked for by someone on the site, where stocks never opened before are limited
    (limits.new_stocks). `patient`: a job, which can wait its turn with the data sources.
    """
    symbol = normalize_symbol(symbol)
    instrument = session.get(Instrument, symbol)
    if not _up_to_date(instrument):
        if _failed_lately(symbol):
            raise NotFoundError("Unknown symbol")
        session.commit()  # gives the database connection back while we wait for Yahoo
        loading = _loading[hash(symbol) % len(_loading)]
        if not loading.acquire(timeout=2 * SLOT_WAIT):
            raise ProviderError("still loading")
        try:
            instrument = session.get(Instrument, symbol, populate_existing=True)
            if not _up_to_date(instrument):
                if visited and not (instrument and instrument.history_loaded_at) and not limits.new_stocks.take():
                    raise ProviderError("too many new stocks today")
                if not _slots.acquire(timeout=None if patient else SLOT_WAIT):
                    raise ProviderError("too many stocks loading")
                try:
                    instrument = _load(session, settings, symbol, instrument, patient)
                except NotFoundError:
                    _remember_failure(symbol)
                    if visited:
                        limits.new_stocks.give_back()  # nothing was stored
                    raise
                finally:
                    _slots.release()
            _ensure_profile(session, instrument)
        finally:
            loading.release()
    else:
        _ensure_profile(session, instrument)
    return instrument


def _load(
    session: Session, settings: Settings, symbol: str, instrument: Instrument | None, patient: bool
) -> Instrument:
    today = dt.date.today()
    full_start = today - dt.timedelta(days=365 * settings.history_years)
    last = session.scalar(select(func.max(DailyPrice.date)).where(DailyPrice.symbol == symbol))
    full = instrument is None or instrument.history_loaded_at is None or last is None
    start = full_start if full else last
    session.commit()

    try:
        bars, meta = _fetch(instrument, symbol, start, settings, patient)
        if not full and meta and meta.split_after_start:
            # Split since the last update: stored bars are on the old scale, reload everything.
            full = True
            bars, meta = _fetch(instrument, symbol, full_start, settings, patient)
    except ProviderError:
        if instrument and instrument.history_loaded_at:
            instrument.history_checked_on = today
            session.commit()
            return instrument
        raise

    if instrument is None:
        # A job may have added it meanwhile.
        session.execute(insert(Instrument).values(symbol=symbol).on_conflict_do_nothing())
        instrument = session.get_one(Instrument, symbol)
    if meta:
        instrument.name = instrument.name or meta.name
        instrument.exchange = instrument.exchange or meta.exchange
        instrument.type = instrument.type or meta.type
        instrument.currency = meta.currency or instrument.currency
    if instrument.is_us and not instrument.currency:
        instrument.currency = "USD"
    if full:
        instrument.history_loaded_at = dt.datetime.now(dt.UTC)
        # Drop the previous history: it may be on another price scale or cover another range.
        session.execute(delete(DailyPrice).where(DailyPrice.symbol == symbol))
    instrument.history_checked_on = today
    session.flush()

    save_bars(session, bars)
    session.commit()
    fx.ensure_currency(session, instrument.currency)
    return instrument


def _ensure_profile(session: Session, instrument: Instrument) -> None:
    """Best-effort, once per instrument: a failure never blocks showing the price. Checks
    `profile` itself (not just `profile_loaded_at`): a symbol that only ever got an empty
    result (Yahoo can return a thin dict with no exception) is tried again
    on a later view (RETRY_AFTER) instead of staying stuck on it forever."""
    # ETF profiles loaded before they had the fund's own figures are fetched again, once.
    outdated = instrument.type == "ETF" and "fund" not in (instrument.profile or {})
    if (instrument.profile and not outdated) or _failed_lately(f"profile {instrument.symbol}"):
        return
    session.commit()
    try:
        instrument.profile = yahoo.fetch_profile(instrument.symbol)
        instrument.profile_loaded_at = dt.datetime.now(dt.UTC)
        session.commit()
    except ProviderError:
        _remember_failure(f"profile {instrument.symbol}")
        session.rollback()
        if instrument.profile:
            # Yahoo down: don't ask again on every view, the monthly refresh will.
            instrument.profile = {**instrument.profile, "fund": {}}
            session.commit()


def history(session: Session, symbol: str) -> list[DailyPrice]:
    return list(
        session.scalars(
            select(DailyPrice).where(DailyPrice.symbol == symbol).order_by(DailyPrice.date)
        )
    )


def preload(session: Session, symbols: list[str]) -> list[Instrument]:
    """Load several instruments in one query, so the session.get of ensure_loaded hits no SQL.

    The session only keeps weak references: hold the returned list while calling ensure_loaded."""
    valid = [s for s in (s.strip().upper() for s in symbols) if SYMBOL_RE.match(s)]
    if not valid:
        return []
    return list(session.scalars(select(Instrument).where(Instrument.symbol.in_(valid))))


def eur_histories(
    session: Session, instruments: list[Instrument]
) -> dict[str, list[tuple[dt.date, float]]]:
    """Daily closes in EUR of several instruments, with two queries whatever their number.

    Days without a usable rate are left out, as with fx.Converter.to_eur one by one."""
    currency = {i.symbol: i.currency for i in instruments}
    converters = fx.converters(session, set(currency.values()))
    points: dict[str, list[tuple[dt.date, float]]] = {s: [] for s in currency}
    if not currency:
        return points
    stmt = (
        select(DailyPrice.symbol, DailyPrice.date, DailyPrice.close)
        .where(DailyPrice.symbol.in_(list(currency)))
        .order_by(DailyPrice.symbol, DailyPrice.date)
    )
    for symbol, day, close in session.execute(stmt):
        eur = converters[currency[symbol]].to_eur(float(close), day)
        if eur is not None:
            points[symbol].append((day, eur))
    return points


def last_two(session: Session, symbol: str) -> list[DailyPrice]:
    return list(
        session.scalars(
            select(DailyPrice)
            .where(DailyPrice.symbol == symbol)
            .order_by(DailyPrice.date.desc())
            .limit(2)
        )
    )


@dataclass
class ProfilePrices:
    """What the stock page's valuation needs from our own daily bars (local currency)."""

    date: dt.date  # latest stored session
    close: float  # its close
    profile_close: float | None  # close of the day Yahoo's profile was fetched (or the one before)
    high_52w: float | None  # over the year to `date`
    low_52w: float | None


def profile_prices(
    session: Session, instrument: Instrument, q: LiveQuote | None = None
) -> ProfilePrices | None:
    """`q`: the latest price, in place of its session's stored close (see live.with_last)."""
    latest = session.scalar(
        select(func.max(DailyPrice.date)).where(DailyPrice.symbol == instrument.symbol)
    )
    if latest is None:
        return None
    year = session.execute(
        select(DailyPrice.date, DailyPrice.close, DailyPrice.high, DailyPrice.low)
        .where(
            DailyPrice.symbol == instrument.symbol,
            DailyPrice.date > latest - dt.timedelta(days=365),
        )
        .order_by(DailyPrice.date)
    ).all()
    highs = [(r.date, float(r.high or r.close)) for r in year]
    lows = [(r.date, float(r.low or r.close)) for r in year]
    close = float(year[-1].close)
    if q:
        # Whatever was stored during that session is within its range.
        highs = [*(h for h in highs if h[0] <= q.session_date), (q.session_date, q.high_local or q.price_local)]
        lows = [*(b for b in lows if b[0] <= q.session_date), (q.session_date, q.low_local or q.price_local)]
        latest, close = q.session_date, q.price_local
    profile_close = None
    if instrument.profile_loaded_at is not None:
        profile_close = session.scalar(
            select(DailyPrice.close)
            .where(
                DailyPrice.symbol == instrument.symbol,
                DailyPrice.date <= instrument.profile_loaded_at.date(),
            )
            .order_by(DailyPrice.date.desc())
            .limit(1)
        )
    return ProfilePrices(
        date=latest,
        close=close,
        profile_close=float(profile_close) if profile_close else None,
        high_52w=max(h for _, h in highs),
        low_52w=min(low for _, low in lows),
    )


def build_profile(
    instrument: Instrument,
    transactions: int | None,
    vix: dict[str, float | str] | None,
    prices: ProfilePrices | None = None,
) -> InstrumentProfile:
    """Maps the curated Yahoo dict (camelCase field names) + market data to the API shape.

    Yahoo's figures were taken on the day its profile was fetched. Those that move with the
    price (market cap, PER, price to book, yield, enterprise value) are brought to the latest
    stored close, and the 52-week range comes from our own bars: the page then agrees with the
    price above it. The rest (EPS, margins, analysts) is as of `fundamentals_date`."""
    p = instrument.profile or {}
    # Today's price over the price the day Yahoo's figures were taken.
    factor = (
        prices.close / prices.profile_close if prices and prices.profile_close else None
    )

    def scaled(key: str) -> float | None:
        value = p.get(key)
        return value * factor if value is not None and factor is not None else value

    cap = p.get("marketCap")
    market_cap = cap * factor if cap is not None and factor is not None else cap
    enterprise_value = p.get("enterpriseValue")
    if enterprise_value is not None and cap is not None and market_cap is not None:
        # The debt and the cash in it don't move with the share price.
        enterprise_value += market_cap - cap
    dividend_yield = p.get("dividendYield")
    if dividend_yield is not None and factor:
        dividend_yield /= factor
    loaded_at = instrument.profile_loaded_at
    return InstrumentProfile(
        is_us=instrument.is_us,
        sector=p.get("sector"),
        industry=p.get("industry"),
        summary=p.get("longBusinessSummary"),
        country=p.get("country"),
        website=p.get("website"),
        employees=p.get("fullTimeEmployees"),
        market_cap=market_cap,
        trailing_pe=scaled("trailingPE"),
        forward_pe=scaled("forwardPE"),
        enterprise_value=enterprise_value,
        price_to_book=scaled("priceToBook"),
        profit_margin=p.get("profitMargins"),
        return_on_equity=p.get("returnOnEquity"),
        debt_to_equity=p.get("debtToEquity"),
        eps=p.get("trailingEps"),
        recommendation=p.get("recommendationKey"),
        target_mean_price=p.get("targetMeanPrice"),
        analyst_count=p.get("numberOfAnalystOpinions"),
        dividend_yield=dividend_yield,
        week52_high=prices.high_52w if prices else p.get("fiftyTwoWeekHigh"),
        week52_low=prices.low_52w if prices else p.get("fiftyTwoWeekLow"),
        average_volume=p.get("averageVolume"),
        price_date=prices.date if prices and factor is not None else None,
        fundamentals_date=loaded_at.date() if loaded_at and p else None,
        transactions_today=transactions,
        vix=Vix(**vix) if vix else None,
    )


__all__ = [
    "InvalidSymbolError",
    "NotFoundError",
    "ProfilePrices",
    "ProviderError",
    "build_profile",
    "ensure_loaded",
    "other_listings",
    "profile_prices",
]


def other_listings(session: Session, instrument: Instrument) -> list[OtherListing]:
    """The company's other listings: a receipt's home listing, or a home listing's receipts."""
    home = instrument.home_symbol or instrument.symbol
    rows = session.scalars(
        select(Instrument)
        .where(
            or_(Instrument.symbol == home, Instrument.home_symbol == home),
            Instrument.symbol != instrument.symbol,
        )
        .order_by(Instrument.is_us, Instrument.symbol)
    ).all()
    return [
        OtherListing(
            symbol=r.symbol,
            country="United States" if r.is_us else r.country,
            currency=r.currency,
        )
        for r in rows
    ]
