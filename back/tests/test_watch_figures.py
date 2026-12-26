"""The advanced table of "Ma liste": periods and dates (no database)."""

import datetime as dt

import pytest

from app.models import Instrument
from app.services import watch_figures
from app.services.watch_figures import Bar


def daily(start: dt.date, closes: list[float]) -> list[tuple[dt.date, float]]:
    return [(start + dt.timedelta(days=i), c) for i, c in enumerate(closes)]


def test_each_period_starts_from_its_own_close():
    # One close a day, rising by 1 from 100 on 2025-12-01: 485 on 2026-12-21.
    points = daily(dt.date(2025, 12, 1), [100.0 + i for i in range(386)])
    assert points[-1] == (dt.date(2026, 12, 21), 485.0)
    got = watch_figures.performances(points)
    assert got["perf_1m"] == pytest.approx((485 / 455 - 1) * 100)
    assert got["perf_6m"] == pytest.approx((485 / 303 - 1) * 100)
    assert got["perf_ytd"] == pytest.approx((485 / 130 - 1) * 100)  # from the close of 2025-12-31
    assert got["perf_1y"] == pytest.approx((485 / 120 - 1) * 100)


def test_a_recent_listing_has_no_long_performance():
    points = daily(dt.date(2026, 10, 1), [50.0] * 60)
    got = watch_figures.performances(points)
    assert got["perf_1m"] == 0
    assert got["perf_6m"] is None and got["perf_ytd"] is None and got["perf_1y"] is None


def test_no_history_gives_no_figure():
    assert set(watch_figures.performances([]).values()) == {None}


def test_a_past_date_is_not_a_next_date():
    today = dt.date(2026, 12, 26)
    assert watch_figures.next_date("2027-01-28", today) == dt.date(2027, 1, 28)
    assert watch_figures.next_date("2026-12-26", today) == today
    assert watch_figures.next_date("2026-12-01", today) is None
    assert watch_figures.next_date(None, today) is None


def test_the_range_covers_a_year_and_the_profile_day_is_found():
    stock = Instrument(symbol="X", profile_loaded_at=dt.datetime(2026, 12, 6, tzinfo=dt.UTC))
    bars = [
        Bar(dt.date(2025, 12, 10), 10, 99, 1),  # more than a year before the last one
        Bar(dt.date(2026, 6, 1), 20, 25, 15),
        Bar(dt.date(2026, 12, 4), 30, 31, 29),
        Bar(dt.date(2026, 12, 21), 40, 41, 39),
    ]
    prices = watch_figures._prices(stock, bars)
    assert (prices.high_52w, prices.low_52w) == (41, 15)
    assert (prices.close, prices.profile_close) == (40, 30)
    assert watch_figures._prices(stock, []) is None


def test_the_close_five_years_back_is_the_last_one_on_or_before_that_day():
    closes = [(dt.date(2021, 12, 17), 9.0), (dt.date(2021, 12, 20), 10.0), (dt.date(2021, 12, 23), 11.0)]
    assert watch_figures.last_before(closes, dt.date(2021, 12, 22)) == (dt.date(2021, 12, 20), 10.0)
    assert watch_figures.last_before(closes, dt.date(2021, 12, 1)) is None
