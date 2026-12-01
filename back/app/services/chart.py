"""Stock page chart ranges that the stored daily history can't serve (Yahoo, cached in memory).

- 1D / 5D: intraday bars (5 / 15 minutes), in EUR like the rest of the site.
- MAX: weekly bars since the listing, in the stock's own currency: the euro only exists since
  1999 and the stored exchange rates go back 5 years, so older closes have no honest EUR value.
Ranges from 1 month to 5 years come from the stored daily history (GET .../history).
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
    "5D": RangeSpec("5d", "15m", dt.timedelta(minutes=10), in_eur=True),
    "MAX": RangeSpec("max", "1wk", dt.timedelta(hours=12), in_eur=False),
}


@dataclass
class ChartPoint:
    time: dt.datetime
    close: float | None  # EUR (None for MAX, or without an exchange rate)
    close_local: float
    volume: int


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
            time=t,
            close=eur(float(close), t.astimezone(tz).date()),
            # Yahoo sends float32-like noise (350.3215026855469): 4 decimals are plenty.
            close_local=round(float(close), 4),
            volume=volume,
        )
        for t, close, volume in series.points
    ]
    prev_local = float(series.previous_close) if series.previous_close is not None else None
    first_day = series.points[0][0].astimezone(tz).date()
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
