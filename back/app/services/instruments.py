"""Instruments are loaded on demand: full history the first time, then at most one update per day."""

import datetime as dt
import re

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import DailyPrice, Instrument
from app.providers import yahoo
from app.providers.common import Bar, NotFoundError, ProviderError
from app.providers.massive import MassiveClient
from app.schemas import InstrumentProfile, Vix
from app.services import fx
from app.services.upsert import PRICE_COLUMNS, upsert

SYMBOL_RE = re.compile(r"^[A-Z0-9.\-^=&]{1,32}$")

# Massive free tier serves 2 years of daily history.
MASSIVE_HISTORY = dt.timedelta(days=730)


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
    instrument: Instrument | None, symbol: str, start: dt.date, settings: Settings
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
                return massive.daily_range(symbol, massive_start, today), None
        except ProviderError:
            raise yahoo_error from None


def ensure_loaded(session: Session, settings: Settings, symbol: str) -> Instrument:
    """Return the instrument with its history loaded and updated today.

    Raises NotFoundError for unknown symbols and ProviderError when every source failed
    (only if nothing is stored yet: stale data is better than no data).
    """
    symbol = normalize_symbol(symbol)
    instrument = session.get(Instrument, symbol)
    today = dt.date.today()

    if instrument and instrument.history_loaded_at and instrument.history_checked_on == today:
        _ensure_profile(session, instrument)
        return instrument

    full_start = today - dt.timedelta(days=365 * settings.history_years)
    last = session.scalar(select(func.max(DailyPrice.date)).where(DailyPrice.symbol == symbol))
    full = instrument is None or instrument.history_loaded_at is None or last is None
    start = full_start if full else last

    try:
        bars, meta = _fetch(instrument, symbol, start, settings)
        if not full and meta and meta.split_after_start:
            # Split since the last update: stored bars are on the old scale, reload everything.
            full = True
            bars, meta = _fetch(instrument, symbol, full_start, settings)
    except ProviderError:
        if instrument and instrument.history_loaded_at:
            instrument.history_checked_on = today
            session.commit()
            return instrument
        raise

    if instrument is None:
        instrument = Instrument(symbol=symbol)
        session.add(instrument)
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
    _ensure_profile(session, instrument)
    return instrument


def _ensure_profile(session: Session, instrument: Instrument) -> None:
    """Best-effort, once per instrument: a failure never blocks showing the price. Checks
    `profile` itself (not just `profile_loaded_at`): a symbol that only ever got an empty
    result (Yahoo can return a thin dict with no exception) keeps retrying on a later view
    instead of staying stuck on it forever."""
    if instrument.profile:
        return
    try:
        instrument.profile = yahoo.fetch_profile(instrument.symbol)
        instrument.profile_loaded_at = dt.datetime.now(dt.UTC)
        session.commit()
    except ProviderError:
        session.rollback()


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


def build_profile(
    instrument: Instrument, transactions: int | None, vix: dict[str, float | str] | None
) -> InstrumentProfile:
    """Maps the curated Yahoo dict (camelCase field names) + market data to the API shape."""
    p = instrument.profile or {}
    return InstrumentProfile(
        is_us=instrument.is_us,
        sector=p.get("sector"),
        industry=p.get("industry"),
        summary=p.get("longBusinessSummary"),
        country=p.get("country"),
        website=p.get("website"),
        employees=p.get("fullTimeEmployees"),
        market_cap=p.get("marketCap"),
        trailing_pe=p.get("trailingPE"),
        forward_pe=p.get("forwardPE"),
        enterprise_value=p.get("enterpriseValue"),
        price_to_book=p.get("priceToBook"),
        profit_margin=p.get("profitMargins"),
        return_on_equity=p.get("returnOnEquity"),
        debt_to_equity=p.get("debtToEquity"),
        eps=p.get("trailingEps"),
        recommendation=p.get("recommendationKey"),
        target_mean_price=p.get("targetMeanPrice"),
        analyst_count=p.get("numberOfAnalystOpinions"),
        dividend_yield=p.get("dividendYield"),
        week52_high=p.get("fiftyTwoWeekHigh"),
        week52_low=p.get("fiftyTwoWeekLow"),
        average_volume=p.get("averageVolume"),
        transactions_today=transactions,
        vix=Vix(**vix) if vix else None,
    )


__all__ = ["InvalidSymbolError", "NotFoundError", "ProviderError", "build_profile", "ensure_loaded"]
