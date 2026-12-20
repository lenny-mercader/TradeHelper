import bisect
import datetime as dt
from decimal import Decimal
from types import SimpleNamespace

from app.services import real_history

D = [dt.date(2026, 3, d) for d in range(2, 7)]  # five sessions


class FakePrices:
    def __init__(self, closes):
        self.dates, self.eur = list(D), list(closes)

    def at(self, day):
        i = bisect.bisect_right(self.dates, day) - 1
        return self.eur[i] if i >= 0 else None


def _t(id_, kind, day, qty, amount, fee=0):
    return SimpleNamespace(
        id=id_, kind=kind, symbol="AAA", traded_at=dt.datetime.combine(day, dt.time(10)),
        quantity=Decimal(qty), amount=Decimal(amount), fee=Decimal(fee), tax=Decimal(0),
    )


def test_value_follows_the_shares_and_the_index_gets_the_same_money():
    trades = [_t(1, "buy", D[0], 10, 100), _t(2, "sell", D[3], 5, 60)]
    stock = FakePrices([10, 11, 12, 12, 13])
    index = FakePrices([100, 100, 110, 110, 110])
    h = real_history.build(trades, {"AAA": stock}, index, "sp500")
    assert h.dates == D
    assert h.values == [100, 110, 120, 60, 65]
    # 100 € buys 1 unit at 100; the 60 € sale takes 60/110 of a unit out.
    assert h.benchmark[0] == 100 and h.benchmark[2] == 110
    assert abs(h.benchmark[3] - 50) < 1e-9


def test_no_trades_no_curve():
    h = real_history.build([], {}, None, "cac40")
    assert h.dates == [] and h.benchmark_key == "cac40"
