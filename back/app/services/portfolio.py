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
from app.services import crypto, fx, instruments, live, trading

BENCHMARK = "SPY"  # S&P 500 ETF, converted to EUR like everything else
# Indices a portfolio can be compared with, by key: the symbol (an index, or an ETF following it).
BENCHMARKS = {
    "sp500": BENCHMARK,
    "nasdaq": "^IXIC",
    "msci_world": "URTH",
    "cac40": "^FCHI",
    "msci_emu": "CSEMU.MI",
}
# Sector and country labels stay in English (as the data has them): the site translates them.
UNKNOWN = "Unknown"


def refresh(session: Session, settings: Settings, user_id: str, portfolio_id: int | None = None) -> Portfolio:
    """Bring the portfolio's instruments (and the benchmark) up to date, then fill pending orders.

    ensure_loaded calls a provider at most once per symbol per day; a provider failure keeps the
    stored history (orders then fill on the next refresh).
    """
    portfolio_id = trading.get_portfolio(session, user_id, portfolio_id).id
    session.commit()  # it may have just been created
    for symbol in sorted(trading.held_symbols(session, portfolio_id) | {BENCHMARK}):
        try:
            instruments.ensure_loaded(session, settings, symbol)
        except ProviderError:
            session.rollback()
    trading.process_portfolio(session, user_id, portfolio_id)
    return trading.get_portfolio(session, user_id, portfolio_id)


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

    def add_live(self, quote: live.LiveQuote | None) -> None:
        """End with the latest price, in place of what was stored from its session on (see
        live.with_last)."""
        if quote is None or quote.price_eur is None:
            return
        while self.dates and self.dates[-1] >= quote.session_date:
            for column in (self.dates, self.eur, self.local):
                column.pop()
        self.dates.append(quote.session_date)
        self.eur.append(quote.price_eur)
        self.local.append(quote.price_local)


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
    # Set when `close` is an intraday price (delayed up to ~15 min) rather than a daily close.
    live_as_of: dt.datetime | None = None


@dataclass
class Journal:
    """What the trader's sells add up to (fees included): the journal's scoreboard."""

    trades: int
    wins: int
    win_rate: float | None  # % of sells at a gain
    average_gain: float | None  # %, over the sells at a gain
    average_loss: float | None  # %, over the sells at a loss (negative)


def journal(trades: list[trading.ClosedTrade]) -> Journal:
    gains = [t.percent for t in trades if t.gain > 0]
    losses = [t.percent for t in trades if t.gain <= 0]
    return Journal(
        trades=len(trades),
        wins=len(gains),
        win_rate=len(gains) / len(trades) * 100 if trades else None,
        average_gain=sum(gains) / len(gains) if gains else None,
        average_loss=sum(losses) / len(losses) if losses else None,
    )


@dataclass
class Summary:
    initial_cash: float
    cash: float
    reserved: float
    collateral: float  # EUR blocked by short positions (see trading.short_collateral)
    available: float
    positions_value: float
    total: float
    pnl: float
    pnl_percent: float
    realized: float
    fees: float  # every simulated brokerage fee paid since the start
    journal: Journal
    started_on: dt.date
    benchmark: str  # key of BENCHMARKS
    benchmark_percent: float | None
    positions: list[PositionView]
    allocation: dict[str, list[tuple[str, float]]]  # dimension -> [(label, % of positions)]
    # Latest intraday price used in the valuation, if any.
    live_as_of: dt.datetime | None = None


def _live(
    session: Session, instruments: list[Instrument], closing: bool = False
) -> dict[str, live.LiveQuote]:
    """Latest prices of these instruments and the benchmark (cached; empty if Yahoo fails)."""
    wanted = list(instruments)
    if all(i.symbol != BENCHMARK for i in wanted) and (spy := session.get(Instrument, BENCHMARK)):
        wanted.append(spy)
    return live.quotes(session, wanted, closing)


def load_benchmark(session: Session, settings, benchmark: str) -> None:
    """Bring the index's history up to date (the S&P 500 already is, see refresh())."""
    if benchmark == "sp500":
        return
    try:
        instruments.ensure_loaded(session, settings, BENCHMARKS[benchmark])
    except ProviderError:
        pass  # stale or missing: the comparison shows what is stored, or nothing


def _index_live(session: Session, symbol: str, closing: bool = False) -> live.LiveQuote | None:
    """The index's latest price, if any (cached)."""
    index = session.get(Instrument, symbol)
    return _live(session, [index] if index else [], closing).get(symbol)


def _allocation(positions: list[PositionView], attr: str) -> list[tuple[str, float]]:
    total = sum(p.value or 0 for p in positions)
    if total <= 0:
        return []
    buckets: dict[str, float] = {}
    for p in positions:
        label = getattr(p, attr) or UNKNOWN
        buckets[label] = buckets.get(label, 0) + (p.value or 0)
    return sorted(((k, v / total * 100) for k, v in buckets.items()), key=lambda kv: -kv[1])


def benchmark_percent(
    session: Session,
    started_on: dt.date,
    live_quote: live.LiveQuote | None = None,
    symbol: str = BENCHMARK,
) -> float | None:
    """The index's change in EUR (S&P 500 by default) since the portfolio start (up to its intraday price, if any).

    Base: the close of the start day (or the last one before it). Orders placed that day can
    only fill on later sessions, so the start day's own move belongs to neither side.
    """
    index = session.get(Instrument, symbol)
    if index is None:
        return None
    prices = _Prices(session, index, since=started_on)
    prices.add_live(live_quote)
    base = prices.at(started_on)
    if not base or not prices.eur:
        return None
    return (prices.eur[-1] / base - 1) * 100


def value_positions(
    session: Session, holdings: dict[str, tuple[float, float]], closing: bool = False
) -> list[PositionView]:
    """Positions valued at the latest price (live when recent), in EUR: {symbol: (quantity, cost)}.

    Shared by the paper portfolio and the real accounts (services/real.py); `weight` is left
    for the caller."""
    held = session.scalars(select(Instrument).where(Instrument.symbol.in_(holdings))).all()
    live_quotes = _live(session, list(held), closing)
    views: list[PositionView] = []
    for instrument in held:
        prices = _Prices(session, instrument, since=dt.date.today() - dt.timedelta(days=30))
        live_quote = live_quotes.get(instrument.symbol)
        prices.add_live(live_quote)
        qty, cost = holdings[instrument.symbol]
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
                # On the amount at stake: what was paid, or what a short sale brought in.
                pnl_percent=(value - cost) / abs(cost) * 100 if value is not None and cost else None,
                weight=None,
                # Coins have neither: "Crypto" in both breakdowns, like ETFs in the sectors.
                sector=profile.get("sector")
                or {"ETF": "ETF", crypto.TYPE: crypto.MARKET}.get(instrument.type or "", UNKNOWN),
                # The company's country, as in the catalogue (Medtronic: Ireland, ASML: Netherlands).
                country=(
                    crypto.MARKET
                    if instrument.type == crypto.TYPE
                    else instrument.country
                    or profile.get("country")
                    or ("United States" if instrument.is_us else None)
                )
                or UNKNOWN,
                live_as_of=(
                    live_quote.as_of
                    if live_quote and live_quote.in_session and prices.last_date == live_quote.session_date
                    else None
                ),
            )
        )
    return views


def summary(
    session: Session, portfolio: Portfolio, benchmark: str = "sp500", closing: bool = False
) -> Summary:
    symbol = BENCHMARKS[benchmark]  # the index the performance is compared with
    book = trading.build_book(trading.fills(session, portfolio.id))
    pending = trading.pending_orders(session, portfolio.id)
    views = value_positions(
        session, {s: (float(p.quantity), float(p.cost)) for s, p in book.positions.items()}, closing
    )

    cash = float(portfolio.cash)
    reserved = float(trading.reserved_cash(pending))
    collateral = float(trading.short_collateral(session, book))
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
        collateral=collateral,
        available=cash - reserved - collateral,
        positions_value=positions_value,
        total=total,
        pnl=total - initial,
        pnl_percent=(total / initial - 1) * 100 if initial else 0,
        realized=float(book.realized),
        fees=float(book.fees),
        journal=journal(book.trades),
        started_on=portfolio.started_on,
        benchmark=benchmark,
        benchmark_percent=benchmark_percent(session, portfolio.started_on, _index_live(session, symbol, closing), symbol),
        positions=views,
        allocation={
            "sector": _allocation(views, "sector"),
            "country": _allocation(views, "country"),
            "currency": _allocation(views, "currency"),
        },
        live_as_of=max((v.live_as_of for v in views if v.live_as_of), default=None),
    )


@dataclass
class History:
    dates: list[dt.date]
    values: list[float]  # portfolio value, EUR
    benchmark: list[float | None]  # the initial cash invested in the index on the start day
    benchmark_key: str = "sp500"


def history(
    session: Session, portfolio: Portfolio, benchmark: str = "sp500", closing: bool = False
) -> History:
    """Daily portfolio value since the start, next to the same money put in the index."""
    index = BENCHMARKS[benchmark]
    start = portfolio.started_on
    initial = float(portfolio.initial_cash)
    all_fills = trading.fills(session, portfolio.id)
    symbols = {f.symbol for f in all_fills} | {index}
    instruments_by_symbol = {
        i.symbol: i for i in session.scalars(select(Instrument).where(Instrument.symbol.in_(symbols)))
    }
    prices = {s: _Prices(session, i, since=start) for s, i in instruments_by_symbol.items()}
    # The latest prices make the last point (cached, shared with summary()).
    for symbol, quote in _live(session, list(instruments_by_symbol.values()), closing).items():
        if symbol in prices:
            prices[symbol].add_live(quote)

    axis = sorted(
        {d for p in prices.values() for d in p.dates if d >= start} | {start}
    )
    spy = prices.get(index)
    spy_base = spy.at(start) if spy else None  # same base as benchmark_percent

    values: list[float] = []
    benchmark_list: list[float | None] = []
    applied = 0
    # One book kept up day after day: made again for each, thousands of orders would take minutes.
    book = trading.Book()
    for day in axis:
        while applied < len(all_fills) and all_fills[applied].filled_on <= day:
            trading.add_fill(book, all_fills[applied])
            applied += 1
        value = initial + float(book.cash_flow)
        for symbol, pos in book.positions.items():
            close = prices[symbol].at(day) if symbol in prices else None
            if close is not None:
                value += close * float(pos.quantity)
        values.append(value)
        spy_close = spy.at(day) if spy else None
        benchmark_list.append(initial * spy_close / spy_base if spy_close and spy_base else None)

    return History(dates=axis, values=values, benchmark=benchmark_list, benchmark_key=benchmark)


