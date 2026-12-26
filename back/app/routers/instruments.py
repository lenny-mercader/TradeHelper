from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.auth import OptionalUser
from app.models import Instrument
from app.routers.deps import (
    DAILY,
    LIVE,
    PRICES,
    ClosingDep,
    SessionDep,
    SettingsDep,
    cache_for,
    load_instrument,
    provider_errors,
)
from app.schemas import Chart, ChartPoint, HistoryPoint, InstrumentProfile, LiveQuote, Quote
from app.services import chart as chart_service
from app.services import etf, fx, instruments, live, market, vix as vix_service
from app.services.instruments import normalize_symbol
from app.services.quotes import build_quote, watchlist_flags, with_live

router = APIRouter(prefix="/instruments", tags=["instruments"])


@router.get("/{symbol}")
def get_instrument(
    symbol: str, session: SessionDep, settings: SettingsDep, user_id: OptionalUser, closing: ClosingDep
) -> Quote:
    """Loads the instrument's history on first access (Yahoo, Massive as fallback).

    `followed`/`favorite` reflect the signed-in user's watchlist (always false when anonymous).
    """
    instrument = load_instrument(session, settings, symbol)
    followed, favorite = watchlist_flags(session, user_id, instrument.symbol)
    quote = build_quote(session, instrument, followed, favorite)
    return with_live(session, [instrument], [quote], closing)[0]


@router.get("/{symbol}/history", dependencies=[cache_for(PRICES)])
def get_history(
    symbol: str, session: SessionDep, settings: SettingsDep, closing: ClosingDep
) -> list[HistoryPoint]:
    """Daily bars, the last one being the latest price (services/live.py)."""
    instrument = load_instrument(session, settings, symbol)
    rows = instruments.history(session, instrument.symbol)
    converter = fx.Converter(session, instrument.currency, since=rows[0].date if rows else None)
    points = [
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
    q = live.quote(session, instrument, closing)
    if q is None or not points:
        return points
    stored = next((p for p in reversed(points) if p.date == q.session_date), None)
    last = HistoryPoint(
        date=q.session_date,
        close=q.price_eur,
        close_local=q.price_local,
        volume=q.volume if q.volume is not None else stored.volume if stored else 0,
        open_local=stored.open_local if stored else q.open_local,
        high_local=max(stored.high_local, q.high_local) if stored else q.high_local,
        low_local=min(stored.low_local, q.low_local) if stored else q.low_local,
    )
    return [*(p for p in points if p.date < q.session_date), last]


@router.get("/{symbol}/profile", dependencies=[cache_for(PRICES)])
def get_profile(
    symbol: str, session: SessionDep, settings: SettingsDep, closing: ClosingDep
) -> InstrumentProfile:
    """Sector, description, valuation, analyst views... (Yahoo, refreshed monthly, price-dependent
    figures brought to the latest close) plus today's US
    transaction count (Massive) and the VIX. Public: none of this is personal."""
    instrument = load_instrument(session, settings, symbol)
    transactions = market.transactions_today(session, instrument.symbol) if instrument.is_us else None
    prices = instruments.profile_prices(session, instrument, live.quote(session, instrument, closing))
    profile = instruments.build_profile(instrument, transactions, vix_service.get_vix(), prices)
    profile.other_listings = instruments.other_listings(session, instrument)
    profile.fund = etf.fund_details(session, instrument)
    return profile


@router.get("/{symbol}/live", dependencies=[cache_for(LIVE)])
def get_live(symbol: str, session: SessionDep, closing: ClosingDep) -> LiveQuote | None:
    """Latest price: the session in progress (delayed up to ~15 min) or its close once it is over;
    null when Yahoo is unavailable or behind the stored bars. Cached ~3 min.

    Only for instruments already opened (GET /instruments/{symbol} first)."""
    with provider_errors():
        instrument = session.get(Instrument, normalize_symbol(symbol))
    if instrument is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown symbol")
    session.commit()  # gives the database connection back while we wait for Yahoo
    q = live.quote(session, instrument, closing)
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
        recent=q.in_session,
        market_open=q.market_open,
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
        session.commit()  # gives the database connection back while we wait for Yahoo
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
