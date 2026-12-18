"""Chart ranges that the stored daily history can't serve (Yahoo, cached in memory).

- 1D / 5D / 1M: intraday bars (5 minutes / 15 minutes / 1 hour), closes also in EUR like the
  rest of the site.
- MAX: weekly bars since the listing, in the stock's own currency only: the euro only exists
  since 1999 and the stored exchange rates go back 5 years, so older closes have no honest EUR
  value.
Every bar also carries its open/high/low in the stock's currency, for candlestick charts.
Daily ranges (1 month to 5 years) come from the stored history (GET .../history).
"""

import datetime as dt
import threading
from dataclasses import dataclass
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models import Instrument
from app.providers import yahoo
from app.services import fx


@dataclass(frozen=True)
class RangeSpec:
    period: str
    interval: str
    ttl: dt.timedelta
    in_eur: bool


RANGES = {
    "1D": RangeSpec("1d", "5m", dt.timedelta(minutes=2), in_eur=True),
    # Pro mode: the same day at 1-minute or 15-minute bars.
    "1D_1m": RangeSpec("1d", "1m", dt.timedelta(minutes=1), in_eur=True),
    "1D_15m": RangeSpec("1d", "15m", dt.timedelta(minutes=2), in_eur=True),
    "5D": RangeSpec("5d", "15m", dt.timedelta(minutes=10), in_eur=True),
    "1M": RangeSpec("1mo", "60m", dt.timedelta(minutes=30), in_eur=True),
    "MAX": RangeSpec("max", "1wk", dt.timedelta(hours=12), in_eur=False),
}


@dataclass
class ChartPoint:
    time: dt.datetime
    close: float | None  # EUR (None for MAX, or without an exchange rate)
    close_local: float
    volume: int
    open_local: float
    high_local: float
    low_local: float


@dataclass
class Chart:
    range: str
    currency: str | None
    in_eur: bool
    points: list[ChartPoint]
    previous_close: float | None  # EUR (local for MAX): reference line of the 1D chart
    previous_close_local: float | None


_cache: dict[tuple[str, str], tuple[dt.datetime, yahoo.Series]] = {}
_lock = threading.Lock()


def _series(symbol: str, range_: str) -> yahoo.Series:
    """Raises ProviderError / NotFoundError (failures are not cached: the caller shows an error)."""
    spec = RANGES[range_]
    now = dt.datetime.now(dt.UTC)
    with _lock:
        hit = _cache.get((symbol, range_))
    if hit and now - hit[0] < spec.ttl:
        return hit[1]
    series = yahoo.fetch_series(symbol, spec.period, spec.interval)
    with _lock:
        _cache[(symbol, range_)] = (now, series)
    return series


def _price(value: object) -> float:
    # Yahoo sends float32-like noise (350.3215026855469): 4 decimals are plenty.
    return round(float(value), 4)  # type: ignore[arg-type]


def chart(session: Session, instrument: Instrument, range_: str) -> Chart:
    spec = RANGES[range_]
    series = _series(instrument.symbol, range_)
    currency = instrument.currency or series.currency
    tz = ZoneInfo(series.exchange_tz) if series.exchange_tz else dt.UTC
    converter = fx.Converter(session, currency) if spec.in_eur else None

    def eur(amount: float, day: dt.date) -> float | None:
        return converter.to_eur(amount, day) if converter else None

    points = [
        ChartPoint(
            time=bar.time,
            close=eur(float(bar.close), bar.time.astimezone(tz).date()),
            close_local=_price(bar.close),
            volume=bar.volume,
            open_local=_price(bar.open),
            high_local=_price(bar.high),
            low_local=_price(bar.low),
        )
        for bar in series.points
    ]
    prev_local = float(series.previous_close) if series.previous_close is not None else None
    first_day = series.points[0].time.astimezone(tz).date()
    prev = (
        eur(prev_local, first_day - dt.timedelta(days=1)) if prev_local is not None else None
    )
    return Chart(
        range=range_,
        currency=currency,
        in_eur=spec.in_eur,
        points=points,
        previous_close=prev if spec.in_eur else prev_local,
        previous_close_local=prev_local,
    )
