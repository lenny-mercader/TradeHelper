"""Daily value of the real accounts, next to the same money put in an index on the same days."""

import datetime as dt
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Instrument, RealTrade
from app.providers.common import ProviderError
from app.services import instruments, live, real
from app.services.portfolio import BENCHMARKS, _Prices


@dataclass
class History:
    dates: list[dt.date]
    values: list[float]  # EUR, the positions held that day at that day's close
    benchmark: list[float | None]  # EUR, each buy put in the index, each sale taken out of it
    benchmark_key: str


def flows(trades: list[RealTrade]) -> list[tuple[dt.date, float]]:
    """Money into (+) and out of (-) the positions, by trade day: buys with their fees and taxes,
    sales net of them. Dividends and free shares bring nothing in."""
    out = []
    for t in trades:
        amount, costs = float(t.amount), float(t.fee) + float(t.tax)
        if t.kind == "buy":
            out.append((t.traded_at.date(), amount + costs))
        elif t.kind == "sell":
            out.append((t.traded_at.date(), -(amount - costs)))
    return out


def build(
    trades: list[RealTrade], prices: dict[str, _Prices], index: _Prices | None, key: str
) -> History:
    trades = sorted(trades, key=lambda t: (t.traded_at, t.id or 0))
    if not trades:
        return History([], [], [], key)
    start = trades[0].traded_at.date()
    axis = sorted({d for p in prices.values() for d in p.dates if d >= start} | {start})
    money = flows(trades)

    values: list[float] = []
    benchmark: list[float | None] = []
    held: dict[str, float] = {}
    units = 0.0  # of the index
    applied = flow_i = 0
    for day in axis:
        while applied < len(trades) and trades[applied].traded_at.date() <= day:
            t = trades[applied]
            qty = float(t.quantity)
            if t.kind in ("buy", "bonus"):
                held[t.symbol] = held.get(t.symbol, 0) + qty
            elif t.kind == "sell":
                held[t.symbol] = max(held.get(t.symbol, 0) - qty, 0)
            applied += 1
        while flow_i < len(money) and money[flow_i][0] <= day:
            level = index.at(money[flow_i][0]) if index else None
            if level:
                units = max(units + money[flow_i][1] / level, 0)
            flow_i += 1
        value = 0.0
        for symbol, qty in held.items():
            close = prices[symbol].at(day) if qty > 0 and symbol in prices else None
            if close is not None:
                value += close * qty
        values.append(value)
        level = index.at(day) if index else None
        benchmark.append(units * level if level else None)
    return History(axis, values, benchmark, key)


def history(
    session: Session, settings, user_id: str, account_id: int | None, benchmark: str, closing: bool = False
) -> History:
    trades = real.trades(session, user_id, account_id)
    if not trades:
        return History([], [], [], benchmark)
    start = min(t.traded_at for t in trades).date()
    symbol = BENCHMARKS[benchmark]
    try:
        instruments.ensure_loaded(session, settings, symbol)
    except ProviderError:
        pass  # stale or missing: the index line shows what is stored, or nothing
    held = {t.symbol for t in trades}
    wanted = held | {symbol}
    found = {i.symbol: i for i in session.scalars(select(Instrument).where(Instrument.symbol.in_(wanted)))}
    since = start - dt.timedelta(days=7)  # a close on or before the first trade day
    index = _Prices(session, found[symbol], since=since) if symbol in found else None
    prices = {s: _Prices(session, i, since=since) for s, i in found.items() if s in held}
    # The curve ends where the summary above it stands.
    for s, q in live.quotes(session, list(found.values()), closing).items():
        if s in prices:
            prices[s].add_live(q)
        if index and s == symbol:
            index.add_live(q)
    return build(trades, prices, index, benchmark)
