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
