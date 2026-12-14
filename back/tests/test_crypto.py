import datetime as dt
from decimal import Decimal

from app.services import crypto


def test_base_drops_the_pair_and_yahoo_collision_numbers():
    assert crypto.base("BTC-USD") == "BTC"
    assert crypto.base("HYPE32196-USD") == "HYPE"


def test_stablecoins_and_wrapped_coins_are_pegged():
    assert crypto.is_pegged("USDT-USD")
    assert crypto.is_pegged("WBTC-USD")
    assert crypto.is_pegged("STETH-USD")
    assert not crypto.is_pegged("BTC-USD")
    assert not crypto.is_pegged("SOL-USD")


def test_clean_name_drops_the_quote_currency():
    assert crypto.clean_name("Bitcoin USD") == "Bitcoin"
    assert crypto.clean_name("USD Coin") == "USD Coin"


def quote(symbol: str, price: float = 10.0, **extra) -> dict:
    return {
        "symbol": symbol,
        "quoteType": "CRYPTOCURRENCY",
        "currency": "USD",
        "marketCap": 1e9,
        "longName": f"{symbol} USD",
        "regularMarketPrice": price,
        **extra,
    }


def test_listed_needs_a_usd_crypto_quote_above_the_minimum_price():
    assert crypto._listed(quote("BTC-USD"))
    assert not crypto._listed(quote("SHIB-USD", price=0.000003))
    assert not crypto._listed(quote("BTC-EUR", currency="EUR"))
    assert not crypto._listed(quote("BTC-USD", quoteType="EQUITY"))
    assert not crypto._listed(quote("BTC-USD", marketCap=None))


class FakeSession:
    def __init__(self):
        self.executed = []
        self.committed = False

    def execute(self, statement):
        self.executed.append(statement)

    def commit(self):
        self.committed = True


def test_refresh_keeps_the_last_complete_day_and_its_previous_close(monkeypatch):
    today = dt.date(2026, 12, 14)
    day = lambda d: dt.date(2026, 12, d)  # noqa: E731
    monkeypatch.setattr(crypto.yahoo, "screen_crypto", lambda count: [quote("BTC-USD"), quote("ETH-USD")])
    monkeypatch.setattr(
        crypto.yahoo,
        "daily_closes",
        lambda symbols: {
            # Today's bar is still moving: ignored.
            "BTC-USD": [(day(12), Decimal("100"), 5), (day(13), Decimal("110"), 6), (day(14), Decimal("90"), 1)],
            # A missing day: no previous close rather than a change over two days.
            "ETH-USD": [(day(11), Decimal("10"), 5), (day(13), Decimal("12"), 6)],
        },
    )
    saved = {}
    monkeypatch.setattr(crypto, "upsert", lambda session, model, rows, keys, update: saved.update({model.__name__: rows}))
    monkeypatch.setattr(crypto.fx, "ensure_currency", lambda session, currency: None)

    session = FakeSession()
    assert crypto.refresh_crypto(session, today) == "ok: 2 cryptocurrencies on 2026-12-13"

    btc, eth = saved["CryptoSnapshot"]
    assert (btc["date"], btc["close"], btc["prev_close"], btc["rank"]) == (day(13), Decimal("110"), Decimal("100"), 1)
    assert (eth["close"], eth["prev_close"], eth["rank"]) == (Decimal("12"), None, 2)
    assert saved["Instrument"][0]["name"] == "BTC-USD"
    assert session.committed


def test_refresh_keeps_the_catalogue_when_yahoo_returns_no_data(monkeypatch):
    monkeypatch.setattr(crypto.yahoo, "screen_crypto", lambda count: [quote("BTC-USD")])
    monkeypatch.setattr(crypto.yahoo, "daily_closes", lambda symbols: {})
    session = FakeSession()
    assert crypto.refresh_crypto(session, dt.date(2026, 12, 14)).startswith("error")
    assert session.executed == [] and not session.committed


def test_crypto_catalogue_sorts_coins_without_a_figure_last():
    from app.services.catalog_browse import sorted_missing_last

    changes = [("A", 2.0), ("B", None), ("C", -1.0), ("D", 5.0)]
    change = lambda c: c[1]  # noqa: E731
    assert [c[0] for c in sorted_missing_last(changes, change, descending=True)] == ["D", "A", "C", "B"]
    assert [c[0] for c in sorted_missing_last(changes, change, descending=False)] == ["C", "A", "D", "B"]
