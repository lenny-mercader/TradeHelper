"""Paper-trading rules that need no database: fill prices, split adjustment, positions."""

import datetime as dt
from decimal import Decimal as D

import pytest

from app.services.portfolio import journal
from app.services.trading import (
    Fill,
    build_book,
    fee_for,
    fill_price,
    is_fractional,
    split_factor,
    valid_quantity,
)

DAY = dt.date(2026, 12, 1)


# --- fill_price(type, side, price, open, low, high) ---------------------------------------


def test_market_order_fills_at_the_open():
    assert fill_price("market", "buy", None, D("100"), D("95"), D("110")) == D("100")
    assert fill_price("market", "sell", None, D("100"), D("95"), D("110")) == D("100")


@pytest.mark.parametrize(
    ("limit", "expected"),
    [
        (D("105"), D("100")),  # opened below the limit: better price, the open
        (D("100"), D("100")),  # limit exactly at the open
        (D("97"), D("97")),  # the low reached the limit during the day
        (D("95"), D("95")),  # limit exactly at the low
        (D("94"), None),  # never that low: not filled
    ],
)
def test_limit_buy(limit, expected):
    assert fill_price("limit", "buy", limit, D("100"), D("95"), D("110")) == expected


@pytest.mark.parametrize(
    ("limit", "expected"),
    [
        (D("90"), D("100")),  # opened above the limit: the open
        (D("108"), D("108")),  # the high reached it
        (D("110"), D("110")),
        (D("111"), None),
    ],
)
def test_limit_sell(limit, expected):
    assert fill_price("limit", "sell", limit, D("100"), D("95"), D("110")) == expected


@pytest.mark.parametrize(
    ("stop", "expected"),
    [
        (D("105"), D("100")),  # gapped below the stop: sold at the open, worse than the stop
        (D("97"), D("97")),  # the low went through the stop
        (D("95"), D("95")),
        (D("94"), None),  # never triggered
    ],
)
def test_stop_sell(stop, expected):
    assert fill_price("stop", "sell", stop, D("100"), D("95"), D("110")) == expected


@pytest.mark.parametrize(
    ("stop", "expected"),
    [
        (D("105"), D("105")),  # reached during the session
        (D("98"), D("100")),  # opened above the stop: bought back at the open, worse
        (D("120"), None),  # never reached
    ],
)
def test_stop_buy_protects_a_short(stop, expected):
    assert fill_price("stop", "buy", stop, D("100"), D("95"), D("110")) == expected


# --- split_factor ----------------------------------------------------------------------------


def test_split_factor():
    assert split_factor(D("100"), D("50")) == D("0.5")  # 2-for-1
    assert split_factor(D("10"), D("100")) == D("10")  # 1-for-10 reverse split
    assert split_factor(D("100"), D("125")) == D("1.25")  # 4-for-5 reverse split
    assert split_factor(D("100"), D("80")) == D("0.8")  # 5-for-4, the smallest common split
    assert split_factor(D("100"), D("100.5")) == 1  # rounding between sources, not a split
    assert split_factor(D("100"), D("85")) == 1  # a partial bar's close moved: not a split
    assert split_factor(None, D("50")) == 1  # unknown: leave the quantity alone
    assert split_factor(D("100"), None) == 1


# --- build_book ------------------------------------------------------------------------------


def buy(symbol, qty, amount, factor=D(1)):
    return Fill(symbol, "buy", qty, D(amount), DAY, factor)


def sell(symbol, qty, amount, factor=D(1)):
    return Fill(symbol, "sell", qty, D(amount), DAY, factor)


def test_average_cost_and_realized_pnl():
    book = build_book(
        [
            buy("AAPL", 10, "1000"),  # 100 / share
            buy("AAPL", 10, "1200"),  # 120 / share -> average 110
            sell("AAPL", 5, "650"),  # 130 / share: +100 vs 5 x 110
        ]
    )
    pos = book.positions["AAPL"]
    assert pos.quantity == 15
    assert pos.cost == D("1650")  # 15 x 110
    assert book.realized == D("100")
    assert book.cash_flow == D("-1550")  # -1000 - 1200 + 650


def test_selling_everything_closes_the_position():
    book = build_book([buy("MC.PA", 3, "2100"), sell("MC.PA", 3, "1950")])
    assert "MC.PA" not in book.positions
    assert book.realized == D("-150")
    assert book.cash_flow == D("-150")


def test_split_after_a_buy_multiplies_the_shares():
    # 10 shares bought before a 2-for-1 split: the adjusted history halved the fill day's price.
    book = build_book([buy("NVDA", 10, "1000", factor=D("0.5"))])
    pos = book.positions["NVDA"]
    assert pos.quantity == 20
    assert pos.sellable() == 20
    assert pos.cost == D("1000")  # what was paid does not change


def test_sell_after_a_split_uses_the_new_share_count():
    book = build_book(
        [
            buy("NVDA", 10, "1000", factor=D("0.5")),  # 20 shares today
            sell("NVDA", 20, "1100"),  # placed after the split: factor 1
        ]
    )
    assert "NVDA" not in book.positions
    assert book.realized == D("100")


def test_split_rounding_keeps_whole_shares():
    # 3-for-1 with prices rounded to 6 decimals: 33.333333 / 100 is not exactly 1/3.
    factor = D("33.333333") / D("100")
    pos = build_book([buy("X", 10, "1000", factor=factor)]).positions["X"]
    assert pos.quantity == 30


def test_reverse_split_can_leave_a_fraction_that_cannot_be_sold():
    pos = build_book([buy("X", 15, "150", factor=D("10"))]).positions["X"]
    assert pos.quantity == D("1.5")
    assert pos.sellable() == 1


def test_crypto_quantities_go_down_to_eight_decimals():
    assert valid_quantity(D("0.00000001"), fractional=True)
    assert valid_quantity(D("0.5"), fractional=True)
    assert not valid_quantity(D("0.000000001"), fractional=True)
    assert not valid_quantity(D("0"), fractional=True)
    assert not valid_quantity(D("0.5"), fractional=False)
    assert valid_quantity(D("3"), fractional=False)
    assert is_fractional("CRYPTOCURRENCY") and not is_fractional("CS")


def test_a_crypto_holding_is_sold_whole_and_never_snapped():
    pos = build_book([buy("BTC-USD", D("0.9995"), "40000")]).positions["BTC-USD"]
    assert pos.quantity == D("0.9995")  # not rounded to 1 like split dust
    assert pos.sellable(fractional=True) == D("0.9995")
    assert pos.sellable() == 0


def test_a_tiny_crypto_holding_stays_in_the_book():
    book = build_book([buy("BTC-USD", D("0.0002"), "8"), sell("BTC-USD", D("0.0001"), "4")])
    assert book.positions["BTC-USD"].quantity == D("0.0001")


def test_fees_follow_an_online_broker():
    assert fee_for(D("5000.00"), fractional=False) == D("5.00")  # 0.1 %
    assert fee_for(D("300.00"), fractional=False) == D("1.00")  # at least 1 EUR
    assert fee_for(D("400.00"), fractional=True) == D("1.00")  # crypto: 0.25 %, no minimum
    assert fee_for(D("1.00"), fractional=True) == D("0.00")


def test_fees_count_in_the_cost_and_the_gain():
    day = dt.date(2026, 12, 1)
    book = build_book(
        [
            Fill("AAPL", "buy", D(10), D("1000.00"), day, fee=D("1.00")),
            Fill("AAPL", "sell", D(10), D("1010.00"), day + dt.timedelta(days=1), fee=D("1.01")),
        ]
    )
    # +10 EUR on the price, but 2.01 EUR of fees: the round trip gains 7.99 EUR.
    assert book.realized == D("7.99")
    assert book.fees == D("2.01")
    assert book.cash_flow == D("7.99")
    assert [t.gain for t in book.trades] == [D("7.99")]


def test_journal_counts_wins_and_losses():
    day = dt.date(2026, 12, 1)
    book = build_book(
        [
            Fill("A", "buy", D(1), D("100.00"), day),
            Fill("B", "buy", D(1), D("100.00"), day),
            Fill("C", "buy", D(1), D("100.00"), day),
            Fill("A", "sell", D(1), D("110.00"), day),  # +10 %
            Fill("B", "sell", D(1), D("130.00"), day),  # +30 %
            Fill("C", "sell", D(1), D("95.00"), day),  # -5 %
        ]
    )
    j = journal(book.trades)
    assert (j.trades, j.wins) == (3, 2)
    assert j.win_rate == pytest.approx(200 / 3)
    assert j.average_gain == pytest.approx(20)
    assert j.average_loss == pytest.approx(-5)
    assert journal([]).win_rate is None


def test_pro_quiz_needs_every_right_answer():
    from app.services.profile import PRO_QUIZ, quiz_passed

    assert quiz_passed(dict(PRO_QUIZ))
    assert not quiz_passed({**PRO_QUIZ, "max_loss": "nothing"})
    assert not quiz_passed({})


def test_price_alert_levels():
    from app.services.alerts import reached

    assert reached("above", D("100"), high=100.5, low=95)
    assert not reached("above", D("100"), high=99.9, low=95)
    assert reached("below", D("90"), high=95, low=89)
    assert not reached("below", D("90"), high=95, low=None)


def _fill(side: str, qty: int, amount: str, fee: str = "0") -> Fill:
    return Fill("TSLA", side, D(qty), D(amount), DAY, fee=D(fee))


def test_a_short_gains_when_the_price_falls():
    book = build_book([_fill("short", 10, "2000", "2"), _fill("cover", 10, "1500", "1.5")])
    assert "TSLA" not in book.positions
    assert book.realized == D("1998") - D("1501.5")  # sale net of fees, minus buy-back with fees
    assert book.cash_flow == book.realized
    assert book.trades[0].cost == D("1998")


def test_a_partly_covered_short_keeps_its_average_sale_price():
    book = build_book([_fill("short", 10, "2000"), _fill("cover", 4, "1000")])
    pos = book.positions["TSLA"]
    assert pos.quantity == -6
    assert pos.cost == D("-1200")  # 6 shares sold at 200
    assert book.realized == D("-200")  # 4 x 200 = 800 brought in, 1000 to buy back: a loss
