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
from collections import OrderedDict
from dataclasses import dataclass
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models import Instrument
from app.providers import yahoo
from app.providers.common import ProviderError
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

# Pro mode: other bar lengths per period ("<period>_<interval>"). Yahoo keeps 1-minute bars for
# 7 days and 5/15-minute bars for 60 days; longer periods use hours, weeks or months.
_TTL = {"1m": 1, "5m": 2, "15m": 10, "60m": 30, "1wk": 360, "1mo": 720}  # minutes
_EXTRA = {
    "5D": ("5d", ("1m", "5m", "60m")),
    "1M": ("1mo", ("15m",)),
    "3M": ("3mo", ("60m", "1wk")),
    "6M": ("6mo", ("60m", "1wk")),
    "YTD": ("ytd", ("60m", "1wk")),
    "1Y": ("1y", ("60m", "1wk")),
    "5Y": ("5y", ("1wk", "1mo")),
    "MAX": ("max", ("1mo",)),
}
for _range, (_period, _intervals) in _EXTRA.items():
    for _interval in _intervals:
        RANGES[f"{_range}_{_interval}"] = RangeSpec(
            _period,
            _interval,
            dt.timedelta(minutes=_TTL[_interval]),
            # Converted to EUR, except over years (no exchange rates that far back).
            in_eur=_range not in ("5Y", "MAX"),
        )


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


# The last charts asked for. A stock's charts weigh about 8 MB in all, on a server of 512 MB.
MAX_POINTS = 60_000  # about 40 MB
_cache: OrderedDict[tuple[str, str], tuple[dt.datetime, yahoo.Series]] = OrderedDict()
_lock = threading.Lock()
# Asked of Yahoo at once: when it is slow, the rest of the site must keep threads to answer.
_slots = threading.BoundedSemaphore(16)
SLOT_WAIT = 3  # seconds


def _keep(key: tuple[str, str], at: dt.datetime, series: yahoo.Series) -> None:
    with _lock:
        _cache[key] = (at, series)
        _cache.move_to_end(key)
        kept = sum(len(s.points) for _, s in _cache.values())
        while kept > MAX_POINTS and len(_cache) > 1:
            kept -= len(_cache.popitem(last=False)[1][1].points)


def _series(symbol: str, range_: str) -> yahoo.Series:
    """Raises ProviderError / NotFoundError (failures are not cached: the caller shows an error)."""
    spec = RANGES[range_]
    now = dt.datetime.now(dt.UTC)
    with _lock:
        hit = _cache.get((symbol, range_))
    if hit and now - hit[0] < spec.ttl:
        return hit[1]
    if not _slots.acquire(timeout=SLOT_WAIT):
        raise ProviderError("too many charts loading")
    try:
        series = yahoo.fetch_series(symbol, spec.period, spec.interval)
    finally:
        _slots.release()
    _keep((symbol, range_), now, series)
    return series


def _price(value: object) -> float:
    """Without Yahoo's float32-like noise (350.3215026855469): 4 decimals, or 6 significant digits
    below 1 (some coins trade at 0.000003)."""
    price = float(value)  # type: ignore[arg-type]
    return round(price, 4) if abs(price) >= 1 else float(f"{price:.6g}")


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
