"""Risk measures of the real portfolio, from the daily closes already stored: the current
positions with their current weights, replayed over the last year (as if held all along)."""

import datetime as dt
import math
import statistics
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import DailyPrice
from app.providers.common import ProviderError
from app.services import instruments, real

DAYS = 365
MIN_RETURNS = 60  # fewer sessions than this: too little to say anything
TRADING_DAYS = 252

# What the portfolio is compared with, by key: the symbol (an index, or an ETF that follows it).
BENCHMARKS = {
    "sp500": "^GSPC",
    "nasdaq": "^IXIC",
    "msci_world": "URTH",
    "cac40": "^FCHI",
    "msci_emu": "CSEMU.MI",
}


@dataclass
class Pair:
    a: str
    b: str
    correlation: float


@dataclass
class Risk:
    sessions: int = 0  # daily returns the figures rest on
    volatility: float | None = None  # % a year
    annual_return: float | None = None  # % a year, average of daily returns
    sharpe: float | None = None  # return / volatility, no risk-free rate
    beta: float | None = None  # against the S&P 500
    max_drawdown: float | None = None  # %, negative
    pairs: list[Pair] = field(default_factory=list)  # most correlated positions first
    currencies: dict[str, float] = field(default_factory=dict)  # % of the value
    # The benchmark over the same sessions: volatility, annual_return, sharpe, max_drawdown.
    market: dict[str, float | None] = field(default_factory=dict)


def _stats(returns: list[float]) -> dict[str, float | None]:
    sd = statistics.stdev(returns)
    mean = statistics.fmean(returns)
    level, peak, worst = 1.0, 1.0, 0.0
    for r in returns:
        level *= 1 + r
        peak = max(peak, level)
        worst = min(worst, level / peak - 1)
    return {
        "volatility": sd * math.sqrt(TRADING_DAYS) * 100,
        "annual_return": mean * TRADING_DAYS * 100,
        "sharpe": mean / sd * math.sqrt(TRADING_DAYS) if sd > 0 else None,
        "max_drawdown": worst * 100,
    }


def _returns(dates: list[dt.date], closes: list[tuple[dt.date, float]]) -> list[float]:
    """Daily returns on `dates`, the last close carried over days the stock didn't trade."""
    by_day = dict(closes)
    out, last, prev = [], None, None
    first = min(by_day) if by_day else None
    for d in dates:
        if d in by_day:
            last = by_day[d]
        out.append(0.0 if last is None or prev is None or prev <= 0 or (first and d <= first) else last / prev - 1)
        prev = last
    return out


def compute(
    weights: dict[str, float], closes: dict[str, list[tuple[dt.date, float]]], bench: list[tuple[dt.date, float]]
) -> Risk:
    dates = [d for d, _ in bench]
    risk = Risk(sessions=max(len(dates) - 1, 0))
    if risk.sessions < MIN_RETURNS or not weights:
        return risk
    series = {s: _returns(dates, closes.get(s, []))[1:] for s in weights}
    market = _returns(dates, bench)[1:]
    portfolio = [sum(weights[s] * series[s][i] for s in weights) for i in range(len(market))]

    for name, value in _stats(portfolio).items():
        setattr(risk, name, value)
    risk.market = _stats(market)
    var_m = statistics.variance(market)
    risk.beta = statistics.covariance(portfolio, market) / var_m if var_m > 0 else None

    symbols = sorted(weights)
    for i, a in enumerate(symbols):
        for b in symbols[i + 1 :]:
            try:
                c = statistics.correlation(series[a], series[b])
            except statistics.StatisticsError:  # a series that never moves
                continue
            risk.pairs.append(Pair(a, b, c))
    risk.pairs.sort(key=lambda p: -p.correlation)
    risk.pairs = risk.pairs[:5]
    return risk


def _closes(session: Session, symbol: str, since: dt.date) -> list[tuple[dt.date, float]]:
    rows = session.execute(
        select(DailyPrice.date, DailyPrice.close)
        .where(DailyPrice.symbol == symbol, DailyPrice.date >= since)
        .order_by(DailyPrice.date)
    ).all()
    return [(d, float(c)) for d, c in rows]


def measures(
    session: Session, settings, user_id: str, account_id: int | None = None, benchmark: str = "sp500"
) -> Risk:
    bench_symbol = BENCHMARKS[benchmark]
    positions = [p for p in real.summary(session, user_id, account_id).positions if p.value]
    total = sum(p.value for p in positions)
    if not total:
        return Risk()
    since = dt.date.today() - dt.timedelta(days=DAYS)
    for symbol in [bench_symbol, *(p.symbol for p in positions)]:
        try:
            instruments.ensure_loaded(session, settings, symbol)
        except ProviderError:
            pass  # stale or missing history: the figures use what is stored
    risk = compute(
        {p.symbol: p.value / total for p in positions},
        {p.symbol: _closes(session, p.symbol, since) for p in positions},
        _closes(session, bench_symbol, since),
    )
    for p in positions:
        key = p.currency or "?"
        risk.currencies[key] = risk.currencies.get(key, 0) + p.value / total * 100
    return risk
