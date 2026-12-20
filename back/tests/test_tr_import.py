from decimal import Decimal

import pytest

from app.services import tr_import

HEADER = '"datetime","date","account_type","category","type","asset_class","name","symbol","shares","price","amount","fee","tax","currency","original_amount","original_currency","fx_rate","description","transaction_id","counterparty_name","counterparty_iban","payment_reference","mcc_code"\n'


def line(dt, cat, typ, cls, name, isin, shares, price, amount, fee, tax, desc, tid):
    return f'"{dt}","{dt[:10]}","DEFAULT","{cat}","{typ}","{cls}","{name}","{isin}","{shares}","{price}","{amount}","{fee}","{tax}","EUR","","","","{desc}","{tid}","","","",""\n'


FILE = HEADER + "".join(
    [
        line("2026-01-14T19:37:14Z", "CASH", "TRANSFER_INSTANT_INBOUND", "", "", "", "", "", "30.00", "", "", "Incoming transfer", "t0"),
        line("2026-01-14T20:02:36.816Z", "TRADING", "BUY", "FUND", "MSCI China", "IE00BJ5JPG56", "1.0", "5.573", "-5.57", "-1.00", "", "Buy trade IE00BJ5JPG56 iShares IV plc - iShares MSCI China UCITS ETF USD (Acc), quantity: 1", "t1"),
        line("2026-01-14T20:02:36.817Z", "TRADING", "BUY", "FUND", "MSCI China", "IE00BJ5JPG56", "0.256055", "5.573", "-1.43", "", "", "Buy trade IE00BJ5JPG56 iShares IV plc - iShares MSCI China UCITS ETF USD (Acc), quantity: 0.256055", "t2"),
        line("2026-01-26T15:52:28.041Z", "TRADING", "BUY", "STOCK", "Amazon.com", "US0231351067", "0.049", "201.65", "-9.88", "", "", "Buy trade US0231351067 AMAZON.COM INC., quantity: 0.049", "t3"),
        line("2026-01-26T15:52:28.909Z", "CASH", "STOCKPERK", "STOCK", "Amazon.com", "US0231351067", "", "", "9.88", "", "", "Stockperk", "t4"),
        line("2026-04-02T08:29:12Z", "CASH", "DIVIDEND", "STOCK", "TotalEnergies", "FR0000120271", "0.623285", "", "0.53", "", "-0.17", "Cash Dividend for ISIN FR0000120271", "t5"),
        line("2026-12-10T09:57:24Z", "CASH", "CARD_TRANSACTION", "", "Shop", "", "", "", "-52.59", "", "", "Shop", "t6"),
    ]
)


def test_parse_keeps_trades_merges_split_orders_and_ignores_cash():
    p = tr_import.parse(FILE)
    assert p.ignored == 2
    kinds = [(r.kind, r.isin) for r in p.rows]
    assert kinds == [("buy", "IE00BJ5JPG56"), ("buy", "US0231351067"), ("bonus", "US0231351067"), ("dividend", "FR0000120271")]
    china = p.rows[0]
    assert china.quantity == Decimal("1.256055") and china.amount == Decimal("7.00") and china.fee == Decimal("1.00")
    assert china.external_id == "t1" and china.name == "iShares MSCI China UCITS ETF USD (Acc)"
    div = p.rows[3]
    assert div.amount == Decimal("0.53") and div.tax == Decimal("0.17") and div.quantity == 0


def test_other_files_are_refused():
    with pytest.raises(tr_import.ImportError_) as e:
        tr_import.parse("Date;Libellé;Montant\n2026-01-01;x;1\n")
    assert e.value.code == "not_trade_republic"


def test_resolve_prefers_euro_listings_then_the_name():
    results = {
        "IE00B4ND3602": [{"symbol": "PHYMF"}],
        "iShares Physical Gold ETC": [{"symbol": "IGLN.L"}, {"symbol": "PPFB.DE"}, {"symbol": "SGLN.MI"}],
        "US0231351067": [{"symbol": "AMZ.DE"}, {"symbol": "AMZN"}],
    }
    search = lambda q, n: results.get(q, [])  # noqa: E731
    assert tr_import.resolve("IE00B4ND3602", "iShares Physical Gold ETC", False, search) == "PPFB.DE"
    assert tr_import.resolve("US0231351067", "Amazon", False, search) == "AMZN"
    assert tr_import.resolve("XX0000000000", "Nothing", False, search) is None
