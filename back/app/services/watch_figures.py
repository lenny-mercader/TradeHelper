"""Figures of the followed stocks for the advanced table of "Ma liste": performance, 52-week range,
risk, valuation and next dates, from what is already stored and the latest prices (services/live).

Everything is as of `close` (`close_local`), the latest price when they were computed: the page
brings the figures that move with the price to the one it shows.
"""

import datetime as dt
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import CryptoSnapshot, DailyPrice, Instrument, WorldSnapshot
from app.schemas import WatchFigures
from app.services import fx, instruments, live, metrics
from app.services.memo import ttl_cache

# A year and a few days: the close a year before the last session, even after a long holiday.
WINDOW = dt.timedelta(days=380)
FIVE_YEARS = dt.timedelta(days=365 * 5)
# Around that day: room for the stock's last session to be some days old, and for closed days.
MARGIN = dt.timedelta(days=20)


@dataclass
class Bar:
    date: dt.date
    close: float
    high: float
    low: float


def next_date(value: str | None, today: dt.date) -> dt.date | None:
    """A stored calendar date, unless it is already past (the daily job may be late)."""
    day = dt.date.fromisoformat(value) if value else None
    return day if day and day >= today else None


def performances(points: list[tuple[dt.date, float]]) -> dict[str, float | None]:
    """Change in % over each period, from (date, close in EUR), ascending, about a year of them."""
    if len(points) < 2:
        return dict.fromkeys(("perf_1m", "perf_6m", "perf_ytd", "perf_1y"))
    dates = [d for d, _ in points]
    closes = [c for _, c in points]
    # The year to date starts from the last close of the previous year.
    ytd = (dates[-1] - dt.date(dates[-1].year - 1, 12, 31)).days
    return {
        "perf_1m": metrics.perf(dates, closes, 30),
        "perf_6m": metrics.perf(dates, closes, 182),
        "perf_ytd": metrics.perf(dates, closes, ytd),
        "perf_1y": metrics.perf(dates, closes, 365),
    }


def _bars(session: Session, symbols: Sequence[str], today: dt.date) -> dict[str, list[Bar]]:
    out: dict[str, list[Bar]] = {s: [] for s in symbols}
    for symbol, day, close, high, low in session.execute(
        select(DailyPrice.symbol, DailyPrice.date, DailyPrice.close, DailyPrice.high, DailyPrice.low)
        .where(DailyPrice.symbol.in_(symbols), DailyPrice.date >= today - WINDOW)
        .order_by(DailyPrice.symbol, DailyPrice.date)
    ):
        out[symbol].append(Bar(day, float(close), float(high or close), float(low or close)))
    return out


def _closes_around(session: Session, symbols: Sequence[str], day: dt.date) -> dict[str, list[tuple[dt.date, float]]]:
    """Each stock's closes in the days before `day`, ascending."""
    out: dict[str, list[tuple[dt.date, float]]] = {s: [] for s in symbols}
    for symbol, d, close in session.execute(
        select(DailyPrice.symbol, DailyPrice.date, DailyPrice.close)
        .where(DailyPrice.symbol.in_(symbols), DailyPrice.date.between(day - MARGIN, day))
        .order_by(DailyPrice.symbol, DailyPrice.date)
    ):
        out[symbol].append((d, float(close)))
    return out


def with_last(bars: list[Bar], q: live.LiveQuote | None) -> list[Bar]:
    """The bars ending with the latest price (see live.with_last)."""
    if q is None:
        return bars
    high, low = q.high_local or q.price_local, q.low_local or q.price_local
    for b in bars:
        if b.date == q.session_date:
            high, low = max(high, b.high), min(low, b.low)
    return [*(b for b in bars if b.date < q.session_date), Bar(q.session_date, q.price_local, high, low)]


def last_before(closes: list[tuple[dt.date, float]], day: dt.date) -> tuple[dt.date, float] | None:
    return next((c for c in reversed(closes) if c[0] <= day), None)


def _prices(instrument: Instrument, bars: list[Bar]) -> instruments.ProfilePrices | None:
    """What instruments.build_profile needs, from bars already read (see profile_prices)."""
    if not bars:
        return None
    latest = bars[-1]
    year = [b for b in bars if b.date > latest.date - dt.timedelta(days=365)]
    loaded = instrument.profile_loaded_at.date() if instrument.profile_loaded_at else None
    before = [b.close for b in bars if loaded and b.date <= loaded]
    return instruments.ProfilePrices(
        date=latest.date,
        close=latest.close,
        profile_close=before[-1] if before else None,
        high_52w=max(b.high for b in year),
        low_52w=min(b.low for b in year),
    )


@ttl_cache(180)
def load(session: Session, symbols: Sequence[str], closing: bool = False) -> list[WatchFigures]:
    """Kept 3 minutes per list, like the prices."""
    if not symbols:
        return []
    today = dt.date.today()
    found = session.scalars(select(Instrument).where(Instrument.symbol.in_(symbols))).all()
    bars = _bars(session, symbols, today)
    latest = live.quotes(session, list(found), closing)
    five_years_ago = _closes_around(session, symbols, today - FIVE_YEARS)
    converters = fx.converters(session, {i.currency for i in found} | {"USD"})
    # Market caps of the snapshots, for what has no profile (in their currency; coins in USD).
    world = dict(
        session.execute(
            select(WorldSnapshot.symbol, WorldSnapshot.market_cap).where(WorldSnapshot.symbol.in_(symbols))
        ).all()
    )
    coins = dict(
        session.execute(
            select(CryptoSnapshot.symbol, CryptoSnapshot.market_cap).where(CryptoSnapshot.symbol.in_(symbols))
        ).all()
    )

    out = []
    for i in found:
        own = with_last(bars[i.symbol], latest.get(i.symbol))
        converter = converters[i.currency]
        prices = _prices(i, own)
        profile = instruments.build_profile(i, None, None, prices)
        points = [(b.date, eur) for b in own if (eur := converter.to_eur(b.close, b.date)) is not None]
        close = points[-1][1] if points else None
        last_day = own[-1].date if own else today

        perf_5y = None
        # Five years before the stock's own last session, like the comparator.
        old = last_before(five_years_ago[i.symbol], last_day - FIVE_YEARS)
        if close is not None and old:
            base = converter.to_eur(old[1], old[0])
            perf_5y = (close / base - 1) * 100 if base else None

        cap, cap_converter = profile.market_cap, converter
        if cap is None and world.get(i.symbol) is not None:
            cap = float(world[i.symbol])
        elif cap is None and coins.get(i.symbol) is not None:
            cap, cap_converter = float(coins[i.symbol]), converters["USD"]

        calendar = i.calendar or {}
        out.append(
            WatchFigures(
                symbol=i.symbol,
                close=close,
                close_local=own[-1].close if own else None,
                country=i.country or profile.country or ("United States" if i.is_us else None),
                sector=profile.sector,
                **performances(points),
                perf_5y=perf_5y,
                volatility_1y=metrics.compute(points)["volatility_1y"],
                high_52w=prices.high_52w if prices else None,
                low_52w=prices.low_52w if prices else None,
                market_cap=cap_converter.to_eur(cap, last_day) if cap is not None else None,
                pe=profile.trailing_pe,
                forward_pe=profile.forward_pe,
                price_to_book=profile.price_to_book,
                dividend_yield=profile.dividend_yield,
                profit_margin=profile.profit_margin,
                return_on_equity=profile.return_on_equity,
                average_volume=profile.average_volume,
                target_price=profile.target_mean_price,
                next_earnings=next_date(next(iter(calendar.get("earnings") or []), None), today),
                ex_dividend=next_date(calendar.get("ex_dividend"), today),
            )
        )
    return out
