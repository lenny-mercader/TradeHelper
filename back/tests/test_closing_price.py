"""The latest price: a session in progress, its official close, or the close before (no database)."""

import datetime as dt
from decimal import Decimal

import pytest

from app.providers.yahoo import Intraday, session_over
from app.services import live, watch_figures
from app.services.portfolio import _Prices
from app.services.watch_figures import Bar

DAY, BEFORE = dt.date(2026, 12, 23), dt.date(2026, 12, 22)


def at(hour: int, minute: int = 0) -> dt.datetime:
    return dt.datetime(2026, 12, 23, hour, minute, tzinfo=dt.UTC)


def trade(when: dt.datetime, hours: bool = True) -> Intraday:
    """A Paris stock: 08:00 to 16:30 UTC."""
    return Intraday(
        price=Decimal(100), as_of=when, session_date=DAY, previous_close=Decimal(99), currency="EUR",
        opens_at=at(8) if hours else None, closes_at=at(16, 30) if hours else None,
    )  # fmt: skip


@pytest.mark.parametrize(
    ("traded", "now", "trading"),
    [
        (at(10), at(10, 15), True),  # delayed price of an open market
        (at(10), at(11, 20), True),  # lunch break, or a stock that seldom trades
        (at(16, 29), at(16, 40), True),  # closed, but the delayed price isn't the close yet
        (at(16, 35), at(16, 40), False),  # the closing auction
        (at(16, 29), at(16, 55), False),
        (at(13, 5), at(15, 30), False),  # a half day Yahoo's hours don't show
        (at(16, 35), at(16, 35) + dt.timedelta(hours=14), False),  # before the next opening
    ],
)
def test_a_price_is_a_close_once_its_session_is_over(traded, now, trading):
    assert live.in_session(trade(traded), now) is trading


def test_without_hours_a_recent_trade_means_an_open_market():
    assert live.in_session(trade(at(10), hours=False), at(10, 10))
    assert not live.in_session(trade(at(10), hours=False), at(10, 30))


def quote(day: dt.date, price: float, **more) -> live.LiveQuote:
    return live.LiveQuote("X", price, price, "EUR", None, at(10), day, **more)


def test_the_latest_price_takes_the_place_of_a_stored_partial_close():
    points = [(BEFORE, 99.0), (DAY, 97.0)]
    assert live.with_last(points, quote(DAY, 100.0)) == [(BEFORE, 99.0), (DAY, 100.0)]
    assert live.with_last(points[:1], quote(DAY, 100.0)) == [(BEFORE, 99.0), (DAY, 100.0)]
    # Closes preferred: the session in progress goes, stored or not.
    assert live.with_last(points, quote(BEFORE, 99.0)) == [(BEFORE, 99.0)]
    assert live.with_last(points, None) == points


def test_the_portfolio_and_the_figures_follow_the_same_rule():
    prices = _Prices.__new__(_Prices)
    prices.dates, prices.eur, prices.local = [BEFORE, DAY], [99.0, 97.0], [99.0, 97.0]
    prices.add_live(quote(DAY, 100.0))
    assert (prices.dates, prices.eur) == ([BEFORE, DAY], [99.0, 100.0])
    prices.add_live(quote(BEFORE, 99.0))
    assert (prices.dates, prices.eur) == ([BEFORE], [99.0])

    bars = [Bar(BEFORE, 99, 101, 95), Bar(DAY, 97, 98, 96)]
    got = watch_figures.with_last(bars, quote(DAY, 100.0, high_local=100.5, low_local=96.5))
    assert got[-1] == Bar(DAY, 100.0, 100.5, 96)
    assert watch_figures.with_last(bars, quote(BEFORE, 99.0)) == [Bar(BEFORE, 99.0, 101, 95)]


def test_a_screener_price_is_a_close_unless_the_market_trades():
    assert not session_over({"marketState": "REGULAR"})
    assert session_over({"marketState": "POST"}) and session_over({"marketState": "CLOSED"})
    when = at(10).timestamp()
    assert not session_over({"regularMarketTime": when}, at(11))
    assert session_over({"regularMarketTime": when}, at(13))
