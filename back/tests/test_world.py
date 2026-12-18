"""Which screener quotes become catalogue stocks: names, duplicates, filters (no database)."""

import datetime as dt
from decimal import Decimal

from app.services.world import Candidate, Exchange, _candidate, _pick_listings, company_key, link_receipts

PARIS = Exchange("PAR", "France", "EUR")
XETRA = Exchange("GER", "Germany", "EUR", home_reporting_only=True)
LONDON = Exchange("LSE", "United Kingdom", "GBP")


def quote(**fields):
    base = {
        "symbol": "X.PA",
        "longName": "Example SA",
        "quoteType": "EQUITY",
        "currency": "EUR",
        "regularMarketPrice": 10.0,
        "regularMarketPreviousClose": 9.5,
        "regularMarketVolume": 1000,
        "marketCap": 2e9,
        "regularMarketTime": 1_765_000_000,
        "exchangeTimezoneName": "Europe/Paris",
    }
    return base | fields


def test_company_key_ignores_legal_forms_classes_and_accents():
    assert company_key("Toyota Motor Corporation") == company_key("Toyota Motor Corp.")
    assert company_key("Eli Lilly and Company") == company_key("Eli Lilly & Co.")
    assert company_key("Equinix, Inc. Common Stock REIT") == company_key("Equinix, Inc.")
    assert company_key("Nestlé S.A.") == "nestle"
    # Words that tell companies apart stay.
    assert company_key("Siemens Energy AG") != company_key("Siemens Aktiengesellschaft")


def test_candidate_keeps_real_stocks_above_the_threshold():
    c = _candidate(quote(), PARIS, 0, 1.0)
    assert c is not None
    assert (c.symbol, c.country, float(c.close), float(c.prev_close)) == ("X.PA", "France", 10.0, 9.5)


def test_candidate_rejects_bonds_small_caps_and_other_currencies():
    assert _candidate(quote(marketCap=None), PARIS, 0, 1.0) is None  # bonds listed as equities
    assert _candidate(quote(marketCap=1e8), PARIS, 0, 1.0) is None  # below 500 M EUR
    assert _candidate(quote(currency="USD"), PARIS, 0, 1.0) is None  # dual-currency line
    assert _candidate(quote(quoteType="ETF"), PARIS, 0, 1.0) is None


def test_candidate_converts_pence_but_not_the_market_cap():
    c = _candidate(
        quote(symbol="AZN.L", currency="GBp", regularMarketPrice=14510.0, marketCap=2.25e11),
        LONDON,
        0,
        0.86,
    )
    assert c is not None
    assert (c.currency, float(c.close), float(c.market_cap)) == ("GBP", 145.1, 2.25e11)


def test_xetra_keeps_only_companies_reporting_in_euros():
    foreign = quote(symbol="GCP.DE", longName="General Electric Company", financialCurrency="USD")
    home = quote(symbol="SAP.DE", longName="SAP SE", financialCurrency="EUR")
    assert _candidate(foreign, XETRA, 0, 1.0) is None
    assert _candidate(home, XETRA, 0, 1.0) is not None


def test_one_listing_per_company_the_most_traded_unless_a_us_stock():
    tokyo = _candidate(quote(symbol="7203.T", longName="Toyota Motor Corporation", regularMarketVolume=9e6), PARIS, 0, 1.0)
    london = _candidate(quote(symbol="TYT.L", longName="Toyota Motor Corp", regularMarketVolume=5e3), PARIS, 1, 1.0)
    apple = _candidate(quote(symbol="APC.DE", longName="Apple Inc."), PARIS, 2, 1.0)
    kept, dropped = _pick_listings([london, tokyo, apple], us_names={company_key("Apple Inc. Common Stock")})
    assert [c.symbol for c in kept] == ["7203.T"]
    assert dropped == 2


def test_receipts_are_linked_to_their_home_listing():
    def listing(symbol: str, name: str, country: str) -> Candidate:
        return Candidate(
            symbol=symbol, name=name, exchange_name=None, currency="EUR", country=country,
            date=dt.date(2026, 12, 17), close=Decimal(1), prev_close=None, volume=None,
            market_cap=Decimal(1), turnover_eur=1.0, priority=0,
        )

    kept = [
        listing("ASML.AS", "ASML Holding N.V.", "Netherlands"),
        listing("7203.T", "Toyota Motor Corporation", "Japan"),
        listing("9988.HK", "Alibaba Group Holding Limited", "Hong Kong"),
        listing("NOVO-B.CO", "Novo Nordisk A/S", "Denmark"),
        listing("SAN.MC", "Banco Santander, S.A.", "Spain"),
        listing("XVALO.MC", "Vale S.A.", "Spain"),  # Latibex: not Vale's home exchange
    ]
    links = link_receipts(
        [
            ("ASML", "ASML Holding NV"),
            ("TM", "Toyota Motor Corporation American Depositary Shares (Each representing ten Ordinary Shares)"),
            ("BABA", "Alibaba Group Holding Limited American Depositary Shares, each represents eight Ordinary Shares"),
            ("NVO", "Novo-Nordisk A/S"),
            ("TSM", "Taiwan Semiconductor Manufacturing Company Ltd."),  # Taiwan not listed here
            ("BSBR", "BANCO SANTANDER (BRASIL) SA"),
            ("SAN", "Banco Santander S.A."),
            ("VALE", "VALE S.A."),
        ],
        kept,
    )
    assert {s: c.symbol for s, c in links.items()} == {
        "ASML": "ASML.AS",
        "TM": "7203.T",
        "BABA": "9988.HK",
        "NVO": "NOVO-B.CO",
        "SAN": "SAN.MC",
    }
