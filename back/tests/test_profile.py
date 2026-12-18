import datetime as dt

import pytest

from app.models import Instrument
from app.services.instruments import ProfilePrices, build_profile

YAHOO = {
    "marketCap": 4_000.0,
    "enterpriseValue": 3_900.0,  # 100 of net cash
    "trailingPE": 20.0,
    "forwardPE": 16.0,
    "priceToBook": 40.0,
    "dividendYield": 0.5,
    "trailingEps": 8.0,
    "fiftyTwoWeekHigh": 210.0,
    "fiftyTwoWeekLow": 150.0,
    "recommendationKey": "buy",
}


def instrument() -> Instrument:
    return Instrument(
        symbol="NVDA",
        is_us=True,
        profile=dict(YAHOO),
        profile_loaded_at=dt.datetime(2026, 11, 2, 9, tzinfo=dt.UTC),
    )


def test_price_dependent_figures_follow_the_latest_close():
    # Yahoo's figures were taken at 160; the stock now closes at 120 (-25 %).
    prices = ProfilePrices(
        date=dt.date(2026, 12, 17), close=120.0, profile_close=160.0, high_52w=212.0, low_52w=118.0
    )
    p = build_profile(instrument(), None, None, prices)

    assert p.market_cap == pytest.approx(3_000.0)
    assert p.enterprise_value == pytest.approx(2_900.0)  # the net cash doesn't move
    assert p.trailing_pe == pytest.approx(15.0)  # 120 / 8 of EPS
    assert p.forward_pe == pytest.approx(12.0)
    assert p.price_to_book == pytest.approx(30.0)
    assert p.dividend_yield == pytest.approx(0.5 / 0.75)
    # Not price-dependent: as Yahoo gave them.
    assert p.eps == 8.0
    assert p.recommendation == "buy"
    # The range from our own bars, which include today's close.
    assert (p.week52_low, p.week52_high) == (118.0, 212.0)
    assert p.price_date == dt.date(2026, 12, 17)
    assert p.fundamentals_date == dt.date(2026, 11, 2)


def test_yahoo_figures_as_they_are_without_our_prices():
    p = build_profile(instrument(), None, None, None)
    assert p.market_cap == 4_000.0
    assert p.trailing_pe == 20.0
    assert (p.week52_low, p.week52_high) == (150.0, 210.0)
    assert p.price_date is None


def test_no_rescaling_without_the_close_of_the_profile_day():
    prices = ProfilePrices(
        date=dt.date(2026, 12, 17), close=120.0, profile_close=None, high_52w=212.0, low_52w=118.0
    )
    p = build_profile(instrument(), None, None, prices)
    assert p.market_cap == 4_000.0
    assert p.price_date is None  # the figures are not brought to that close
    assert p.week52_high == 212.0
