"""Import of Trade Republic's transaction export (CSV, app > Profile > Account statements).

Kept: buys, sells, dividends and "stockperks" (a purchase refunded by the broker: free shares).
Ignored: transfers, card payments, interest. Amounts are in EUR, as charged; the file names each
security by ISIN, which is looked up on Yahoo (an EUR listing preferred, US listing for US shares).
"""

import csv
import datetime as dt
import io
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation

from app.services.real import OLDEST

SOURCE = "traderepublic"
REQUIRED = {"datetime", "category", "type", "asset_class", "name", "symbol", "shares", "price", "amount", "fee", "tax", "currency", "description", "transaction_id"}
MAX_BYTES = 5_000_000
MAX_TEXT = 300  # a name or a description: past that, it is no longer one
TOO_BIG = Decimal(10) ** 12
# Exchanges whose listing is preferred for a European ISIN, in that order (Yahoo suffixes).
EUR_SUFFIXES = (".PA", ".DE", ".AS", ".MI", ".BR", ".MC", ".F", ".LS", ".VI")
SAME_ORDER = dt.timedelta(seconds=2)  # one order filled in parts comes as several rows


class ImportError_(ValueError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


@dataclass
class Row:
    external_id: str
    kind: str  # buy | sell | dividend | bonus
    at: dt.datetime
    isin: str
    name: str  # the security's full name, from the description when present
    crypto: bool
    quantity: Decimal
    price: Decimal | None
    currency: str
    amount: Decimal  # >= 0
    fee: Decimal
    tax: Decimal


@dataclass
class Parsed:
    rows: list[Row] = field(default_factory=list)
    ignored: int = 0


def _dec(value: str) -> Decimal:
    try:
        number = abs(Decimal(value)) if (value or "").strip() else Decimal(0)
    except InvalidOperation as e:
        raise ImportError_("bad_file", "Not a number") from e
    # "NaN" and "Infinity" are numbers to Python, but would spoil every total of the account.
    if not number.is_finite() or number >= TOO_BIG:
        raise ImportError_("bad_file", "Not an amount")
    return number


def _long_name(description: str, isin: str, fallback: str) -> str:
    # "Buy trade IE00BJ5JPG56 iShares IV plc - iShares MSCI China UCITS ETF USD (Acc), quantity: 1"
    # No regular expression: on a text made for it, one could keep the whole server busy for minutes.
    name, quantity, _ = description[:MAX_TEXT].partition(isin)[2].partition("quantity:")
    name = name.rstrip()
    if not quantity or not name.endswith(","):
        return fallback
    name = name[:-1].strip()
    return (name.split(" - ", 1)[1] if " - " in name else name) or fallback


def _lines(reader: csv.DictReader) -> Iterator[dict[str, str]]:
    """Each line, with empty texts for the columns a short one lacks."""
    try:
        for r in reader:
            yield {k: v or "" for k, v in r.items() if isinstance(k, str)}
    except csv.Error as e:
        raise ImportError_("bad_file", "Unreadable line") from e


def parse(text: str) -> Parsed:
    if len(text) > MAX_BYTES:
        raise ImportError_("file_too_big", "File too big")
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    if not reader.fieldnames or not REQUIRED <= set(reader.fieldnames):
        raise ImportError_("not_trade_republic", "Not a Trade Republic transaction export")
    out = Parsed()
    latest = dt.datetime.now(dt.UTC) + dt.timedelta(days=1)
    for r in _lines(reader):
        t = (r["type"] or "").upper()
        kind = {"BUY": "buy", "SELL": "sell", "DIVIDEND": "dividend", "STOCKPERK": "bonus"}.get(t)
        isin = r["symbol"].strip()[:MAX_TEXT]
        if kind is None or not isin:
            out.ignored += 1
            continue
        try:
            at = dt.datetime.fromisoformat(r["datetime"].replace("Z", "+00:00"))
        except ValueError as e:
            raise ImportError_("bad_file", "Bad date") from e
        if at.tzinfo is None:
            at = at.replace(tzinfo=dt.UTC)
        # The database takes dates that cannot be read back: the account could not be opened any more.
        if at.year < OLDEST.year or at.year > latest.year or at > latest:
            raise ImportError_("bad_file", "Impossible date")
        trade = kind in ("buy", "sell")
        out.rows.append(
            Row(
                external_id=r["transaction_id"],
                kind=kind,
                at=at,
                isin=isin,
                name=_long_name(r["description"], isin, r["name"][:MAX_TEXT] or isin),
                crypto=(r["asset_class"] or "").upper() == "CRYPTO",
                quantity=_dec(r["shares"]) if kind != "dividend" else Decimal(0),
                price=_dec(r["price"]) if trade and r["price"] else None,
                currency=r["currency"] or "EUR",
                amount=_dec(r["amount"]),
                fee=_dec(r["fee"]),
                tax=_dec(r["tax"]),
            )
        )
    return Parsed(rows=merge(out.rows), ignored=out.ignored)


def merge(rows: list[Row]) -> list[Row]:
    """One order filled in parts (same security, side and price, within 2 s) becomes one trade."""
    rows = sorted(rows, key=lambda r: r.at)
    merged: list[Row] = []
    for r in rows:
        last = merged[-1] if merged else None
        if (
            last
            and r.kind in ("buy", "sell")
            and (last.kind, last.isin, last.price) == (r.kind, r.isin, r.price)
            and r.at - last.at <= SAME_ORDER
        ):
            last.quantity += r.quantity
            last.amount += r.amount
            last.fee += r.fee
            last.tax += r.tax
        else:
            merged.append(r)
    return merged


Search = Callable[[str, int], list[dict]]


def _pick(results: list[dict], us: bool, crypto: bool) -> str | None:
    symbols = [r["symbol"] for r in results if r.get("symbol")]
    if crypto:
        return next((s for s in symbols if s.endswith("-USD")), None)
    if us:
        return next((s for s in symbols if "." not in s), None)
    for suffix in EUR_SUFFIXES:
        if found := next((s for s in symbols if s.endswith(suffix)), None):
            return found
    return None


def resolve(isin: str, name: str, crypto: bool, search: Search) -> str | None:
    """The Yahoo symbol of a security: by ISIN first, then by its name."""
    us = isin.startswith("US")
    if not crypto and (found := _pick(search(isin, 10), us, crypto)):
        return found
    return _pick(search(name, 20), us, crypto)
