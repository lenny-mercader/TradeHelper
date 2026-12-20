import datetime as dt
from decimal import Decimal
from types import SimpleNamespace

from app.services import real


def _t(id_, kind, day, qty, amount, fee=0, tax=0, symbol="AAA"):
    return SimpleNamespace(
        id=id_, kind=kind, symbol=symbol, traded_at=dt.datetime(*day), quantity=Decimal(qty),
        amount=Decimal(amount), fee=Decimal(fee), tax=Decimal(tax), price=None,
        price_currency="EUR", stop=None,
    )


def test_tax_summary_by_year_and_kind(monkeypatch):
    pea = SimpleNamespace(id=1, kind="pea")
    cto = SimpleNamespace(id=2, kind="cto")
    book = {
        1: [_t(1, "buy", (2025, 3, 1), 10, 1000), _t(2, "sell", (2026, 5, 1), 5, 700, fee=1)],
        2: [
            _t(3, "buy", (2025, 1, 1), 4, 400),
            _t(4, "sell", (2025, 6, 1), 2, 150),
            _t(5, "dividend", (2025, 7, 1), 0, 12, tax=3),
        ],
    }
    monkeypatch.setattr(real, "accounts", lambda s, u: [pea, cto])
    monkeypatch.setattr(real, "trades", lambda s, u, a=None: book[a])
    rows = real.tax_summary(None, "u")
    assert [(r.year, r.kind) for r in rows] == [(2026, "pea"), (2025, "cto")]
    assert rows[0].gains == 199 and rows[0].sales == 1 and rows[0].net == 199
    assert rows[1].losses == -50 and rows[1].dividends == 9 and rows[1].withheld == 3
