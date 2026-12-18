from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.auth import OptionalUser
from app.models import Instrument
from app.routers.deps import (
    DAILY,
    LIVE,
    SessionDep,
    SettingsDep,
    cache_for,
    load_instrument,
    provider_errors,
)
from app.schemas import Chart, ChartPoint, HistoryPoint, InstrumentProfile, LiveQuote, Quote
from app.services import chart as chart_service
from app.services import fx, instruments, live, market, vix as vix_service
from app.services.instruments import normalize_symbol
from app.services.quotes import build_quote, watchlist_flags

router = APIRouter(prefix="/instruments", tags=["instruments"])


@router.get("/{symbol}")
def get_instrument(
    symbol: str, session: SessionDep, settings: SettingsDep, user_id: OptionalUser
) -> Quote:
    """Loads the instrument's history on first access (Yahoo, Massive as fallback).

    `followed`/`favorite` reflect the signed-in user's watchlist (always false when anonymous).
    """
    instrument = load_instrument(session, settings, symbol)
    followed, favorite = watchlist_flags(session, user_id, instrument.symbol)
    return build_quote(session, instrument, followed, favorite)


@router.get("/{symbol}/history", dependencies=[cache_for(DAILY)])
def get_history(symbol: str, session: SessionDep, settings: SettingsDep) -> list[HistoryPoint]:
    instrument = load_instrument(session, settings, symbol)
    rows = instruments.history(session, instrument.symbol)
    converter = fx.Converter(session, instrument.currency, since=rows[0].date if rows else None)
    return [
        HistoryPoint(
            date=r.date,
            close=converter.to_eur(float(r.close), r.date),
            close_local=float(r.close),
            volume=r.volume,
            open_local=float(r.open),
            high_local=float(r.high),
            low_local=float(r.low),
        )
        for r in rows
    ]


@router.get("/{symbol}/profile", dependencies=[cache_for(DAILY)])
def get_profile(symbol: str, session: SessionDep, settings: SettingsDep) -> InstrumentProfile:
    """Sector, description, valuation, analyst views... (Yahoo, refreshed monthly, price-dependent
    figures brought to the latest close) plus today's US
    transaction count (Massive) and the VIX. Public: none of this is personal."""
    instrument = load_instrument(session, settings, symbol)
    transactions = market.transactions_today(session, instrument.symbol) if instrument.is_us else None
    prices = instruments.profile_prices(session, instrument)
    profile = instruments.build_profile(instrument, transactions, vix_service.get_vix(), prices)
    profile.other_listings = instruments.other_listings(session, instrument)
    return profile


@router.get("/{symbol}/live", dependencies=[cache_for(LIVE)])
def get_live(symbol: str, session: SessionDep) -> LiveQuote | None:
    """Intraday price (delayed up to ~15 min), or null when the market has no newer price than
    the last stored close (closed, not opened yet today) or Yahoo is unavailable. Cached ~3 min.

    Only for instruments already opened (GET /instruments/{symbol} first)."""
    with provider_errors():
        instrument = session.get(Instrument, normalize_symbol(symbol))
    if instrument is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown symbol")
    q = live.quote(session, instrument)
    if q is None:
        return None
    return LiveQuote(
        symbol=q.symbol,
        price=q.price_eur,
        price_local=q.price_local,
        currency=q.currency,
        change_percent=q.change_percent,
        as_of=q.as_of,
        session_date=q.session_date,
        volume=q.volume,
        recent=q.is_recent,
    )


@router.get("/{symbol}/chart", dependencies=[cache_for(LIVE)])
def get_chart(
    symbol: str,
    session: SessionDep,
    range_: Annotated[str, Query(alias="range", max_length=12)] = "1D",
) -> Chart:
    """Bars beyond the stored daily history: intraday (1D: 5 min, or 1 or 15 min in pro mode; 5D: 15 min, 1M: 1 hour) and
    weekly since the listing (MAX), with OHLC in the stock's currency. Cached minutes (1D) to
    hours (MAX); pro mode adds other bar lengths per period (see services/chart.RANGES).
    Daily bars: use /history."""
    if range_ not in chart_service.RANGES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unknown range")
    with provider_errors():
        instrument = session.get(Instrument, normalize_symbol(symbol))
        if instrument is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown symbol")
        c = chart_service.chart(session, instrument, range_)
    return Chart(
        symbol=instrument.symbol,
        range=c.range,
        currency=c.currency,
        in_eur=c.in_eur,
        points=[ChartPoint(**vars(p)) for p in c.points],
        previous_close=c.previous_close,
        previous_close_local=c.previous_close_local,
    )
