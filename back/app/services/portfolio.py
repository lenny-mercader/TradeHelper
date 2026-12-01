"""Paper-trading portfolio valuation: positions, performance and history (EUR).

Everything is rebuilt from the filled orders and the stored price history, so a split (which
rescales that history) or a late exchange rate never leaves a stale stored valuation behind.
"""

import bisect
import datetime as dt
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import DailyPrice, Instrument, Portfolio
from app.providers.common import ProviderError
from app.services import fx, instruments, trading

BENCHMARK = "SPY"  # S&P 500 ETF, converted to EUR like everything else
UNKNOWN = "Inconnu"


def refresh(session: Session, settings: Settings, user_id: str) -> Portfolio:
    """Bring the user's instruments (and the benchmark) up to date, then fill pending orders.

    ensure_loaded calls a provider at most once per symbol per day; a provider failure keeps the
    stored history (orders then fill on the next refresh).
    """
    for symbol in sorted(trading.held_symbols(session, user_id) | {BENCHMARK}):
        try:
            instruments.ensure_loaded(session, settings, symbol)
        except ProviderError:
            session.rollback()
    trading.process_user(session, user_id)
    return trading.get_portfolio(session, user_id)


class _Prices:
    """EUR closes of one instrument, read as of any date (last known close on or before it)."""

    def __init__(self, session: Session, instrument: Instrument, since: dt.date | None = None):
        stmt = select(DailyPrice.date, DailyPrice.close).where(DailyPrice.symbol == instrument.symbol)
        if since:
            # One older bar so the first requested day still has a value.
            stmt = stmt.where(DailyPrice.date >= since - dt.timedelta(days=10))
        converter = fx.Converter(session, instrument.currency, since=since)
        self.dates: list[dt.date] = []
        self.eur: list[float] = []
        self.local: list[float] = []
        for day, close in session.execute(stmt.order_by(DailyPrice.date)):
            eur = converter.to_eur(float(close), day)
            if eur is not None:
                self.dates.append(day)
                self.eur.append(eur)
                self.local.append(float(close))

    def at(self, day: dt.date) -> float | None:
        i = bisect.bisect_right(self.dates, day) - 1
        return self.eur[i] if i >= 0 else None

    @property
    def last_date(self) -> dt.date | None:
        return self.dates[-1] if self.dates else None


@dataclass
class PositionView:
    symbol: str
    name: str | None
    currency: str | None
    quantity: float
    average_cost: float  # EUR per share
    cost: float  # EUR
    close: float | None  # EUR
    close_local: float | None
    date: dt.date | None
    value: float | None  # EUR
    pnl: float | None
    pnl_percent: float | None
    weight: float | None  # % of the total portfolio value
    sector: str
    country: str


@dataclass
class Summary:
    initial_cash: float
    cash: float
    reserved: float
    available: float
    positions_value: float
    total: float
    pnl: float
    pnl_percent: float
    realized: float
    started_on: dt.date
    benchmark_percent: float | None
    positions: list[PositionView]
    allocation: dict[str, list[tuple[str, float]]]  # dimension -> [(label, % of positions)]


def _allocation(positions: list[PositionView], attr: str) -> list[tuple[str, float]]:
    total = sum(p.value or 0 for p in positions)
    if total <= 0:
        return []
    buckets: dict[str, float] = {}
    for p in positions:
        label = getattr(p, attr) or UNKNOWN
        buckets[label] = buckets.get(label, 0) + (p.value or 0)
    return sorted(((k, v / total * 100) for k, v in buckets.items()), key=lambda kv: -kv[1])


def benchmark_percent(session: Session, started_on: dt.date) -> float | None:
    """S&P 500 change in EUR since the portfolio start.

    Base: the close of the start day (or the last one before it). Orders placed that day can
    only fill on later sessions, so the start day's own move belongs to neither side.
    """
    spy = session.get(Instrument, BENCHMARK)
    if spy is None:
        return None
    prices = _Prices(session, spy, since=started_on)
    base = prices.at(started_on)
    if not base or not prices.eur:
        return None
    return (prices.eur[-1] / base - 1) * 100


def summary(session: Session, portfolio: Portfolio) -> Summary:
    user_id = portfolio.user_id
    book = trading.build_book(trading.fills(session, user_id))
    pending = trading.pending_orders(session, user_id)
    held = session.scalars(
        select(Instrument).where(Instrument.symbol.in_(book.positions))
    ).all()

    views: list[PositionView] = []
    for instrument in held:
        pos = book.positions[instrument.symbol]
        prices = _Prices(session, instrument, since=dt.date.today() - dt.timedelta(days=30))
        qty = float(pos.quantity)
        cost = float(pos.cost)
        close = prices.eur[-1] if prices.eur else None
        value = close * qty if close is not None else None
        profile = instrument.profile or {}
        views.append(
            PositionView(
                symbol=instrument.symbol,
                name=instrument.name,
                currency=instrument.currency,
                quantity=qty,
                average_cost=cost / qty if qty else 0,
                cost=cost,
                close=close,
                close_local=prices.local[-1] if prices.local else None,
                date=prices.last_date,
                value=value,
                pnl=value - cost if value is not None else None,
                pnl_percent=(value / cost - 1) * 100 if value is not None and cost else None,
                weight=None,
                sector=profile.get("sector") or ("ETF" if instrument.type == "ETF" else UNKNOWN),
                country=("United States" if instrument.is_us else profile.get("country")) or UNKNOWN,
            )
        )

    cash = float(portfolio.cash)
    reserved = float(trading.reserved_cash(pending))
    positions_value = sum(v.value or 0 for v in views)
    total = cash + positions_value
    for v in views:
        v.weight = (v.value / total * 100) if v.value is not None and total else None
    views.sort(key=lambda v: -(v.value or 0))
    initial = float(portfolio.initial_cash)

    return Summary(
        initial_cash=initial,
        cash=cash,
        reserved=reserved,
        available=cash - reserved,
        positions_value=positions_value,
        total=total,
        pnl=total - initial,
        pnl_percent=(total / initial - 1) * 100 if initial else 0,
        realized=float(book.realized),
        started_on=portfolio.started_on,
        benchmark_percent=benchmark_percent(session, portfolio.started_on),
        positions=views,
        allocation={
            "sector": _allocation(views, "sector"),
            "country": _allocation(views, "country"),
            "currency": _allocation(views, "currency"),
        },
    )


@dataclass
class History:
    dates: list[dt.date]
    values: list[float]  # portfolio value, EUR
    benchmark: list[float | None]  # the initial cash invested in the S&P 500 on the start day


def history(session: Session, portfolio: Portfolio) -> History:
    """Daily portfolio value since the start, next to the same money put in the S&P 500."""
    start = portfolio.started_on
    initial = float(portfolio.initial_cash)
    all_fills = trading.fills(session, portfolio.user_id)
    symbols = {f.symbol for f in all_fills} | {BENCHMARK}
    instruments_by_symbol = {
        i.symbol: i for i in session.scalars(select(Instrument).where(Instrument.symbol.in_(symbols)))
    }
    prices = {s: _Prices(session, i, since=start) for s, i in instruments_by_symbol.items()}

    axis = sorted(
        {d for p in prices.values() for d in p.dates if d >= start} | {start}
    )
    spy = prices.get(BENCHMARK)
    spy_base = spy.at(start) if spy else None  # same base as benchmark_percent

    values: list[float] = []
    benchmark: list[float | None] = []
    applied = 0
    for day in axis:
        while applied < len(all_fills) and all_fills[applied].filled_on <= day:
            applied += 1
        book = trading.build_book(all_fills[:applied])
        value = initial + float(book.cash_flow)
        for symbol, pos in book.positions.items():
            close = prices[symbol].at(day) if symbol in prices else None
            if close is not None:
                value += close * float(pos.quantity)
        values.append(value)
        spy_close = spy.at(day) if spy else None
        benchmark.append(initial * spy_close / spy_base if spy_close and spy_base else None)

    return History(dates=axis, values=values, benchmark=benchmark)


