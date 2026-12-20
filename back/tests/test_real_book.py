import datetime as dt
from decimal import Decimal

from app.models import RealTrade
from app.services import real


def _t(kind, day, qty, amount, fee=0, tax=0, symbol="TTE.PA"):
    return RealTrade(
        id=day,
        symbol=symbol,
        kind=kind,
        traded_at=dt.datetime(2026, 1, day, tzinfo=dt.UTC),
        quantity=Decimal(str(qty)),
        amount=Decimal(str(amount)),
        fee=Decimal(str(fee)),
        tax=Decimal(str(tax)),
    )


def test_average_cost_sale_and_dividend():
    book = real.build(
        [
            _t("buy", 1, 2, 100, fee=1),  # 101 for 2 shares
            _t("buy", 2, 2, 140, fee=1),  # 141 for 2 more: 242 for 4
            _t("sell", 3, 1, 80, fee=1),  # cost 60.50, net 79
            _t("dividend", 4, 3, 2, tax=0.6),
        ]
    )
    qty, cost = book.holdings["TTE.PA"]
    assert qty == 3 and round(cost, 2) == 181.5
    assert round(book.realized, 2) == 18.5
    assert round(book.dividends, 2) == 1.4
    assert round(book.fees, 2) == 3


def test_bonus_refund_and_full_sale_in_fractions():
    book = real.build(
        [
            _t("buy", 1, 0.049, 9.88, symbol="AMZN"),
            _t("bonus", 2, 0, 9.88, symbol="AMZN"),  # the purchase was refunded: free shares
            _t("sell", 3, 0.049, 8.5, fee=1, symbol="AMZN"),
        ]
    )
    assert "AMZN" not in book.holdings
    assert round(book.realized, 2) == 7.5


def test_plan_is_the_latest_buy_with_one_and_only_for_held_stocks():
    first = _t("buy", 1, 1, 100)
    first.stop, first.target, first.note = Decimal("90"), Decimal("130"), "Breakout"
    second = _t("buy", 2, 1, 100)
    second.stop, second.target, second.note = Decimal("95"), None, None
    sold = _t("buy", 3, 1, 50, symbol="AMZN")
    sold.stop = Decimal("40")
    trades = [first, second, sold, _t("sell", 4, 1, 60, symbol="AMZN")]
    for t in trades:
        t.price_currency = "EUR"
    p = real.plans(trades, set(real.build(trades).holdings))
    assert list(p) == ["TTE.PA"]
    assert p["TTE.PA"]["stop"] == 95 and p["TTE.PA"]["target"] is None


def test_journal_counts_wins_losses_payoff_and_kept_stops():
    buy_a = _t("buy", 1, 2, 200)  # 100 a share
    buy_a.stop, buy_a.price, buy_a.price_currency = Decimal("90"), Decimal("100"), "EUR"
    sell_a = _t("sell", 2, 1, 80)  # sold at 80, well under the 90 stop: -20
    sell_a.price, sell_a.price_currency = Decimal("80"), "EUR"
    buy_b = _t("buy", 3, 1, 50, symbol="AMZN")
    sell_b = _t("sell", 4, 1, 90, symbol="AMZN")  # +40, no stop
    sell_b.price, sell_b.price_currency = Decimal("90"), "EUR"
    book = real.build([buy_a, sell_a, buy_b, sell_b])
    j = real.journal(book.closed)
    assert (j["trades"], j["wins"], j["win_rate"]) == (2, 1, 50)
    assert j["average_gain"] == 80 and j["average_loss"] == -20
    assert j["payoff"] == 2 and j["worst"] == -20
    assert (j["stops"], j["stops_kept"]) == (1, 0)


def test_free_shares_sold_count_as_a_win_without_a_percentage():
    book = real.build([_t("buy", 1, 1, 10, symbol="AMZN"), _t("bonus", 2, 0, 10, symbol="AMZN"), _t("sell", 3, 1, 12, symbol="AMZN")])
    j = real.journal(book.closed)
    assert (j["wins"], j["average_gain"]) == (1, None)
    assert book.closed[0].percent is None
