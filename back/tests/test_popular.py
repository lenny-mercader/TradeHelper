"""The market bar: popular stocks, ETFs and coins drawn at random, each kind keeping its share."""

import datetime as dt
import random

import pytest

from app.services import live, popular
from app.services.popular import DRAWS, REDRAW, Pick, draw, label


@pytest.mark.parametrize(
    ("symbol", "name", "fund", "expected"),
    [
        ("TSLA", "Tesla, Inc. Common Stock", False, "Tesla"),
        ("SHOP", "Shopify Inc. Class A subordinate voting shares", False, "Shopify"),
        ("CSCO", "Cisco Systems, Inc. Common Stock (DE)", False, "Cisco Systems"),
        ("ISP.MI", "Intesa Sanpaolo S.p.A.", False, "Intesa Sanpaolo"),
        ("AMZN", "Amazon.Com Inc", False, "Amazon"),
        ("SAP.DE", "SAP SE", False, "SAP"),
        ("QQQ", "Invesco QQQ Trust, Series 1", True, "Invesco QQQ"),
        ("IWDA.L", "iShares Core MSCI World UCITS ETF USD (Acc)", True, "iShares Core MSCI World"),
        ("XLF", "State Street Financial Select Sector SPDR ETF", True, "XLF"),
        ("X", None, False, "X"),
    ],
)
def test_labels_are_short(symbol, name, fund, expected):
    assert label(symbol, name, fund) == expected


def test_the_most_traded_come_first_more_often_but_not_always():
    pool = [Pick(str(i), str(i), str(i)) for i in range(20)]
    firsts = [draw(pool, random.Random(seed))[0].symbol for seed in range(2000)]
    assert firsts.count("0") > 3 * firsts.count("19")
    assert len(set(firsts)) == 20
    assert sorted(p.symbol for p in draw(pool, random.Random(1))) == sorted(p.symbol for p in pool)


POOLS = {kind: [Pick(f"{kind}{i}", f"{kind}{i}", f"{kind}{i}") for i in range(10)] for kind in DRAWS}
POOLS["crypto"][0] = Pick("BTC-USD", "Bitcoin", "Bitcoin")


@pytest.fixture
def bar(monkeypatch):
    def make(now: float = 0, without: set[str] = frozenset(), pools=lambda _: POOLS):
        def raw_quotes(items):
            when = dt.datetime(2026, 12, 24, tzinfo=dt.UTC)
            return [live.MacroQuote(i, s, 1.0, 0.0, when, "USD") for i, s in items if s not in without]

        monkeypatch.setattr(live, "raw_quotes", raw_quotes)
        monkeypatch.setattr(popular, "pools", pools)
        return popular.bar(FakeSession(), now)

    return make


class FakeSession:
    def rollback(self):
        pass


def chosen(items):
    return [i for i in items if i.label]


def test_each_kind_keeps_its_share_whatever_the_draw(bar):
    draws = [chosen(bar(n * REDRAW)) for n in range(50)]
    for items in draws:
        kinds = [i.kind for i in items]
        assert (kinds.count("stock"), kinds.count("etf"), kinds.count("crypto")) == (4, 3, 2)
        assert len({i.opens for i in items}) == len(items)
    assert len({tuple(i.opens for i in items) for items in draws}) > 40


def test_everyone_sees_the_same_draw_until_the_next(bar):
    assert [i.opens for i in bar(10)] == [i.opens for i in bar(REDRAW - 1)]
    assert [i.opens for i in bar(10)] != [i.opens for i in bar(REDRAW + 1)]


def test_one_without_a_price_is_replaced_by_its_own_kind(bar):
    before = chosen(bar())
    lost = next(i.opens for i in before if i.kind == "etf")
    after = chosen(bar(without={lost}))
    assert lost not in [i.opens for i in after]
    assert [i.kind for i in after] == [i.kind for i in before]


def test_bitcoin_shows_once(bar):
    for n in range(50):
        assert [i.opens for i in bar(n * REDRAW)].count("BTC-USD") == 1


def test_the_indices_still_show_without_the_database(bar):
    def down(_):
        raise RuntimeError("database down")

    items = bar(pools=down)
    assert [i.quote.id for i in items] == [id_ for id_, _, _ in live.MACRO]
    assert items[0].opens == "SPY"


def test_the_first_ones_are_already_a_mix(bar):
    for n in range(20):
        assert [i.kind for i in bar(n * REDRAW)][:8] == ["index", "stock", "etf", "crypto"] * 2
