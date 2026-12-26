import datetime as dt
from decimal import Decimal

import pandas as pd
import pytest

from app.models import EtfSnapshot, Instrument
from app.providers import yahoo
from app.providers.common import ProviderError
from app.services import etf


@pytest.mark.parametrize(
    "name",
    [
        "Amundi Nasdaq-100 Daily (2x) Leveraged UCITS ETF Acc",
        "Amundi CAC 40 Daily (-2x) Inverse UCITS ETF Acc",
        "Amundi CAC 40 Daily (-2x) Inv UCITS ETF Acc",
        "Leverage Shares 3x Long Coinbase (COIN) ETP Securities",
        "ProShares UltraPro QQQ",
        "Direxion Daily Semiconductor Bull 3X ETF",
        "2x Short Bitcoin ETP by HAN",
        "ProShares UltraShort S&P500",
        "ProShares Ultra Industrials",
    ],
)
def test_leveraged_and_inverse_funds_are_told_from_their_name(name):
    assert etf.is_leveraged(name)


@pytest.mark.parametrize(
    "name",
    [
        "iShares Core MSCI World UCITS ETF USD (Acc)",
        "Vanguard Short-Term Bond ETF",
        "iShares € Ultrashort Bond UCITS ETF",
        "PIMCO Enhanced Short Maturity Active ETF",
        "Invesco Senior Leveraged Loan ETF",
        "Amundi STOXX Europe 600 UCITS ETF",
        "Amundi EUR Corporate Bond 0-1Y ESG UCITS ETF DR (C)",
        "Xtrackers MSCI World Ex USA UCITS ETF 1C",
    ],
)
def test_ordinary_funds_are_not_leveraged(name):
    assert not etf.is_leveraged(name)


CLOSED = dt.datetime(2026, 12, 23, 16, 35, tzinfo=dt.UTC).timestamp()


def quote(symbol="CW8.PA", **extra) -> dict:
    return {
        "symbol": symbol,
        "quoteType": "ETF",
        "longName": "Amundi MSCI World Swap UCITS ETF EUR Acc",
        "currency": "EUR",
        "regularMarketPrice": 600.5,
        "regularMarketPreviousClose": 598.0,
        "regularMarketTime": CLOSED,
        "exchangeTimezoneName": "Europe/Paris",
        "marketState": "CLOSED",
        "averageDailyVolume3Month": 1000,
        "netExpenseRatio": 0.38,
        **extra,
    }


def test_a_listing_keeps_its_own_currency_in_the_major_unit():
    x = etf.listing(quote("SWDA.L", currency="GBp", regularMarketPrice=9050.5, regularMarketPreviousClose=9000), "LSE")
    assert (x.currency, x.close, x.prev_close) == ("GBP", Decimal("90.505"), Decimal("90"))
    assert (x.exchange, x.date) == ("LSE", dt.date(2026, 12, 23))


def test_lines_without_history_or_that_are_not_funds_are_left_out():
    bare = {"longName": None, "shortName": "ESTX PI OPENN", "averageDailyVolume3Month": None}
    assert etf.listing(quote(**bare), "PAR") is None
    # Vienna: no full name, but a year of prices.
    assert etf.listing(quote(**bare, fiftyTwoWeekChangePercent=4.2), "VIE") is not None
    assert etf.listing(quote(quoteType="EQUITY"), "PAR") is None
    assert etf.listing(quote(regularMarketPrice=None), "PAR") is None


def test_only_new_funds_and_newly_finished_sessions_are_written():
    x = etf.listing(quote(), "PAR")
    trading = etf.listing(quote(marketState="REGULAR", regularMarketPrice=610), "PAR")
    yesterday = {"CW8.PA": (dt.date(2026, 12, 22), Decimal("598"))}
    assert etf.to_store([x], {}) == [x]
    assert etf.to_store([x], yesterday) == [x]
    assert etf.to_store([x], {"CW8.PA": (x.date, Decimal("600.500000"))}) == []
    # A session still trading does not replace the last close.
    assert etf.to_store([trading], yesterday) == []


class FakeSession:
    """Answers refresh_etfs's reads with a catalogue that has 10 funds in Paris."""

    def __init__(self):
        self.deleted, self.committed = [], False

    def execute(self, statement):
        if statement.is_delete:
            self.deleted.append(statement)
            return []
        text = str(statement)
        if "GROUP BY" in text:
            return type("R", (), {"all": lambda self: [("PAR", 10)]})()
        return []

    def scalars(self, statement):
        return []

    def commit(self):
        self.committed = True


def test_an_exchange_that_answers_too_little_keeps_what_it_had(monkeypatch):
    saved = {}
    monkeypatch.setattr(etf, "upsert", lambda session, model, rows, keys, update: saved.update({model: rows}))
    monkeypatch.setattr(etf, "_units_per_eur", lambda session, currencies: {"EUR": 1.0})

    def screen(exchange):
        if exchange == "GER":
            raise ProviderError("Yahoo error (Timeout)")
        return {"PAR": [quote()], "MIL": [quote("CW8.MI")]}.get(exchange, [])

    monkeypatch.setattr(etf.yahoo, "screen_etfs", screen)
    session = FakeSession()
    result = etf.refresh_etfs(session)
    assert result.startswith("warning: 1 ETFs on 1 exchanges")
    assert "PAR: only 1 funds instead of 10" in result and "GER: Yahoo error" in result
    assert [r["symbol"] for r in saved[EtfSnapshot]] == ["CW8.MI"]
    assert saved[EtfSnapshot][0]["turnover_eur"] == pytest.approx(600_500)
    assert saved[Instrument][0]["type"] == "ETF"
    assert session.committed and not session.deleted


def test_a_page_that_times_out_is_asked_once_more(monkeypatch):
    calls = []

    def screen(query, offset, **kwargs):
        calls.append(offset)
        if calls == [0, 250]:
            raise TimeoutError
        return {"total": 300, "quotes": [quote(str(offset))]}

    monkeypatch.setattr(yahoo.yf, "screen", screen)
    assert [q["symbol"] for q in yahoo.screen_etfs("PAR")] == ["0", "250"]
    assert calls == [0, 250, 250]


def test_impossible_yearly_changes_are_not_shown():
    # A 3x fund whose units were consolidated: its usual volume counts the old, smaller units.
    x = etf.listing(quote(longName="Leverage Shares 3x Long Coinbase", fiftyTwoWeekChangePercent=2366), "LSE")
    assert (x.change_1y, x.average_volume, x.leveraged) == (None, None, True)
    # Pounds and pence mixed in London: only the yearly change is wrong.
    x = etf.listing(quote("NXTG.L", fiftyTwoWeekChangePercent=14237), "LSE")
    assert (x.change_1y, x.average_volume) == (None, 1000)
    assert etf.listing(quote(fiftyTwoWeekChangePercent=-98.6), "PAR").change_1y is None
    assert etf.listing(quote(longName="GraniteShares 3x Short X", fiftyTwoWeekChangePercent=-98.6), "PAR").change_1y == -98.6


def test_a_previous_close_in_pounds_is_brought_to_pence():
    x = etf.listing(quote("JUNQ.L", currency="GBp", regularMarketPrice=1717.0, regularMarketPreviousClose=17.1), "LSE")
    assert (x.close, x.prev_close) == (Decimal("17.17"), Decimal("17.1"))


def test_history_mixing_pounds_and_pence_is_put_in_one_unit():
    days = pd.date_range("2026-12-21", periods=4)
    rows = [[7.0, 7.2, 6.9, 7.1], [710, 730, 700, 720], [7.2, 7.4, 7.1, 7.3], [7.3, 750, 730, 740]]
    df, mixed = yahoo.same_unit(pd.DataFrame(rows, index=days, columns=yahoo.OHLC))
    assert mixed
    assert df["Close"].round(6).tolist() == [710, 720, 730, 740]
    assert df["Open"].round(6).tolist() == [700, 710, 720, 730]
    same, mixed = yahoo.same_unit(df)
    assert not mixed and same.equals(df)
