"""ETFs (and other exchange-traded products) of the European and US exchanges, from Yahoo's
screener: one call per 250 funds per exchange, about 100 calls.

Unlike stocks, every listing is kept: the same fund trades in Paris, Milan and Frankfurt, each in
its own currency, and which exchange to buy on is part of the choice. `etf_snapshot` has the last
*finished* session of each, so the catalogue shows closes whatever the time of day; the live
price is on the fund's own page, loaded on demand like any Yahoo symbol.

What Yahoo does not say reliably is left out: the size of European funds (missing for the largest
ones, and in an unstated currency for the others) and whether a fund fits a French PEA.
"""

import datetime as dt
import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Literal
from zoneinfo import ZoneInfo

from sqlalchemy import Float, case, delete, func, select
from sqlalchemy.orm import Session

from app.models import EtfSnapshot, FxRate, Instrument
from app.providers import yahoo
from app.providers.common import ProviderError
from app.schemas import Fund, FundHolding, FundSector
from app.services import fx
from app.services.upsert import upsert

TYPE = "ETF"
PAGE_SIZE = 50

# Yahoo's exchange codes, in the order of the catalogue's filter.
EUROPE = ("PAR", "GER", "LSE", "MIL", "AMS", "EBS", "VIE", "WSE", "MCE", "BRU", "HEL", "CPH", "OSL", "STO")
US = ("PCX", "NGM", "BTS", "NYQ")
EXCHANGES = (*EUROPE, *US)

# Exchanges asked at the same time (Yahoo has no published quota: kept low).
PARALLEL = 4
# An exchange listing fewer than this share of what it had is a Yahoo hiccup, not delistings.
MIN_SHARE_KEPT = 0.5

# Funds that multiply or invert their index's daily move ("2x", "-1x", "Daily Short", "UltraPro").
# "Short" alone is not enough: "Short Term", "Short Duration" and "Ultra Short" are bond funds.
_LEVERAGED = re.compile(
    r"(?<![\w.])[-+]?[1-9](?:\.\d+)?x\b(?!\s*(?:equal))"
    r"|\bx[2-9]\b"
    r"|leveraged?\b"
    r"|\binverse\b|\binv\b"
    r"|\bproshares\s+(?:ultra|short)\b"
    r"|\bultrapro\b|\bultrashort\s+(?!bond|income|duration|term|maturity|government|municipal|treasury)"
    r"|\b(?:bull|bear)\b"
    r"|\bshort(?:dax)?\s+(?:daily|\d)|\bdaily\s+short\b",
    re.IGNORECASE,
)
_NOT_LEVERAGED = re.compile(r"\bun-?leveraged?\b|\bleveraged? loans?\b", re.IGNORECASE)


def is_leveraged(name: str) -> bool:
    return bool(_LEVERAGED.search(_NOT_LEVERAGED.sub(" ", name)))


@dataclass
class Listing:
    symbol: str
    name: str
    exchange: str  # Yahoo's code (EXCHANGES)
    exchange_name: str | None
    currency: str
    date: dt.date
    close: Decimal
    prev_close: Decimal | None
    average_volume: float | None
    expense_ratio: float | None  # % a year
    dividend_yield: float | None  # %
    change_1y: float | None  # %, in the listing's currency
    leveraged: bool
    session_over: bool


# Yahoo's yearly change ignores consolidations of units (a 3x fund that fell 99 % "gains" 2,000 %)
# and mixes pounds and pence in London: beyond these, it is one of those, not a performance.
MAX_CHANGE_1Y = 400
MIN_CHANGE_1Y = -90  # leveraged funds do lose more


def plausible_year(change: float | None, leveraged: bool) -> bool:
    return change is not None and change <= MAX_CHANGE_1Y and (leveraged or change >= MIN_CHANGE_1Y)


def listing(q: dict[str, Any], exchange: str) -> Listing | None:
    """A fund whose page would have something to show, or None.

    Yahoo also lists thousands of lines it knows only one day of (new second listings, unlisted
    share classes, certificates): no full name, no usual volume, no yearly change, no chart."""
    name = (q.get("longName") or q.get("shortName") or "").strip()
    price, when = q.get("regularMarketPrice"), q.get("regularMarketTime")
    if q.get("quoteType") != TYPE or not q.get("symbol") or not name or not price:
        return None
    if not isinstance(when, (int, float)):
        return None
    average_volume, change_1y = q.get("averageDailyVolume3Month"), q.get("fiftyTwoWeekChangePercent")
    if not q.get("longName") and not average_volume and change_1y is None:
        return None
    currency, divisor = yahoo.normalize_currency(q.get("currency"))
    if not currency:
        return None
    tz = q.get("exchangeTimezoneName")
    prev = q.get("regularMarketPreviousClose")
    if prev and divisor > 1:
        prev *= yahoo.to_unit_of(price, prev)
    leveraged = is_leveraged(name)
    # Exactly 0 over a year on a leveraged fund: Yahoo lost its past prices in a consolidation.
    lost = leveraged and change_1y == 0
    if change_1y is not None and (lost or not plausible_year(change_1y, leveraged)):
        if leveraged and (lost or change_1y > MAX_CHANGE_1Y):
            average_volume = None  # counted in units from before the consolidation too
        change_1y = None
    return Listing(
        symbol=q["symbol"],
        name=name,
        exchange=exchange,
        exchange_name=q.get("fullExchangeName"),
        currency=currency,
        date=dt.datetime.fromtimestamp(when, ZoneInfo(tz) if tz else dt.UTC).date(),
        close=round(Decimal(str(price)) / divisor, 6),
        prev_close=round(Decimal(str(prev)) / divisor, 6) if prev else None,
        average_volume=average_volume or None,
        expense_ratio=q.get("netExpenseRatio"),
        dividend_yield=q.get("dividendYield"),
        change_1y=change_1y,
        leveraged=leveraged,
        session_over=yahoo.session_over(q),
    )


def to_store(found: list[Listing], stored: dict[str, tuple[dt.date, Decimal]]) -> list[Listing]:
    """The listings to write: new ones, and those with a newly finished session. A session still
    trading does not replace the last close, and a run with nothing new writes nothing."""
    return [
        x
        for x in found
        if x.symbol not in stored or (x.session_over and stored[x.symbol] != (x.date, x.close))
    ]


def _units_per_eur(session: Session, currencies: set[str]) -> dict[str, float]:
    """Latest rate of each currency; those without one are left out."""
    units = {"EUR": 1.0}
    for currency in currencies - {"EUR"}:
        try:
            fx.ensure_currency(session, currency)
        except ProviderError:
            session.rollback()
            continue
        rate = session.scalar(
            select(FxRate.rate).where(FxRate.currency == currency).order_by(FxRate.date.desc()).limit(1)
        )
        if rate:
            units[currency] = float(rate)
    return units


def _screen(exchange: str) -> tuple[str, list[Listing], str | None]:
    try:
        quotes = yahoo.screen_etfs(exchange)
    except ProviderError as exc:
        return exchange, [], str(exc)
    unique = {q.get("symbol"): q for q in quotes}
    return exchange, [x for q in unique.values() if (x := listing(q, exchange))], None


def refresh_etfs(session: Session) -> str:
    errors: list[str] = []
    found: list[Listing] = []
    before = dict(
        session.execute(select(EtfSnapshot.exchange, func.count()).group_by(EtfSnapshot.exchange)).all()
    )
    with ThreadPoolExecutor(PARALLEL) as pool:
        for exchange, listings, error in pool.map(_screen, EXCHANGES):
            if error is None and len(listings) < before.get(exchange, 0) * MIN_SHARE_KEPT:
                error = f"only {len(listings)} funds instead of {before[exchange]}"
            if error:
                errors.append(f"{exchange}: {error}")  # keeps what it had
            else:
                found += listings
    if not found:
        return f"error: no ETF loaded; {'; '.join(errors)}"

    units = _units_per_eur(session, {x.currency for x in found})
    found = [x for x in found if x.currency in units]
    stored = {
        s: (day, close)
        for s, day, close in session.execute(select(EtfSnapshot.symbol, EtfSnapshot.date, EtfSnapshot.close))
    }
    new = to_store(found, stored)

    # US funds are also in Massive's catalogue, which describes them: only the missing ones here.
    known = {
        s: (name, is_us)
        for s, name, is_us in session.execute(select(Instrument.symbol, Instrument.name, Instrument.is_us))
    }
    upsert(
        session,
        Instrument,
        [
            {
                "symbol": x.symbol,
                "name": x.name,
                "exchange": x.exchange_name,
                "currency": x.currency,
                "type": TYPE,
                "is_us": False,
            }
            for x in new
            if x.symbol not in known or (not known[x.symbol][1] and known[x.symbol][0] != x.name)
        ],
        ("symbol",),
        ("name", "exchange", "currency", "type"),
    )
    columns = (
        "exchange", "date", "close", "prev_close", "turnover_eur",
        "expense_ratio", "dividend_yield", "change_1y", "leveraged",
    )  # fmt: skip
    upsert(
        session,
        EtfSnapshot,
        [
            {
                "symbol": x.symbol,
                "exchange": x.exchange,
                "date": x.date,
                "close": x.close,
                "prev_close": x.prev_close,
                "turnover_eur": x.average_volume * float(x.close) / units[x.currency]
                if x.average_volume
                else None,
                "expense_ratio": x.expense_ratio,
                "dividend_yield": x.dividend_yield,
                "change_1y": x.change_1y,
                "leveraged": x.leveraged,
            }
            for x in new
        ],
        ("symbol",),
        columns,
    )
    # Delisted: out of the catalogue. Only on the exchanges that answered.
    complete = {x.exchange for x in found}
    gone = set(
        session.scalars(select(EtfSnapshot.symbol).where(EtfSnapshot.exchange.in_(complete)))
    ) - {x.symbol for x in found}
    if gone:
        session.execute(delete(EtfSnapshot).where(EtfSnapshot.symbol.in_(gone)))
    session.commit()

    summary = f"{len(found)} ETFs on {len(complete)} exchanges, {len(new)} updated, {len(gone)} removed"
    return f"warning: {summary}; {'; '.join(errors)}" if errors else f"ok: {summary}"


Sort = Literal["turnover", "name", "change", "fee", "year", "yield"]

_CHANGE = case(
    (
        EtfSnapshot.prev_close > 0,
        ((EtfSnapshot.close - EtfSnapshot.prev_close) / EtfSnapshot.prev_close * 100).cast(Float),
    ),
    else_=None,
)


@dataclass
class EtfRow:
    symbol: str
    name: str | None
    exchange: str  # Yahoo's code (EXCHANGES)
    currency: str | None
    close: float | None  # EUR
    close_local: float
    change_percent: float | None  # last finished session
    date: dt.date
    turnover: float | None  # EUR traded on a usual day
    expense_ratio: float | None  # % a year
    dividend_yield: float | None  # %
    change_1y: float | None  # %, in the listing's currency
    leveraged: bool


@dataclass
class EtfPage:
    rows: list[EtfRow]
    total: int


def _like(text: str) -> str:
    return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def search(
    session: Session,
    *,
    q: str | None = None,
    exchanges: list[str] | None = None,
    hide_leveraged: bool = False,
    max_fee: float | None = None,
    min_yield: float | None = None,
    sort: Sort = "turnover",
    descending: bool = True,
    page: int = 1,
) -> EtfPage:
    where = []
    # Every word, in any order: fund names are long ("amundi world" finds "Amundi MSCI World...").
    for word in (q or "").split():
        where.append(
            Instrument.symbol.ilike(_like(word), escape="\\") | Instrument.name.ilike(_like(word), escape="\\")
        )
    if exchanges:
        where.append(EtfSnapshot.exchange.in_(exchanges))
    if hide_leveraged:
        where.append(EtfSnapshot.leveraged.is_(False))
    # Funds whose fee or yield is unknown don't match these filters.
    if max_fee is not None:
        where.append(EtfSnapshot.expense_ratio <= max_fee)
    if min_yield is not None:
        where.append(EtfSnapshot.dividend_yield >= min_yield)

    column = {
        "turnover": EtfSnapshot.turnover_eur,
        "name": func.lower(Instrument.name),
        "change": _CHANGE,
        "fee": EtfSnapshot.expense_ratio,
        "year": EtfSnapshot.change_1y,
        "yield": EtfSnapshot.dividend_yield,
    }[sort]
    base = select(EtfSnapshot).join(Instrument, Instrument.symbol == EtfSnapshot.symbol).where(*where)
    total = session.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = session.execute(
        base.with_only_columns(EtfSnapshot, Instrument.name, Instrument.currency, _CHANGE.label("change"))
        # Funds without the figure last, whichever the direction; the most traded first among equals.
        .order_by(
            (column.desc() if descending else column.asc()).nulls_last(),
            EtfSnapshot.turnover_eur.desc().nulls_last(),
            EtfSnapshot.symbol,
        )
        .offset((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
    ).all()
    converters = fx.converters(session, {r.currency for r in rows if r.currency})
    return EtfPage(
        rows=[
            EtfRow(
                symbol=s.symbol,
                name=name,
                exchange=s.exchange,
                currency=currency,
                close=converters[currency].to_eur(float(s.close), s.date) if currency else None,
                close_local=float(s.close),
                change_percent=change,
                date=s.date,
                turnover=s.turnover_eur,
                expense_ratio=s.expense_ratio,
                dividend_yield=s.dividend_yield,
                change_1y=s.change_1y,
                leveraged=s.leveraged,
            )
            for s, name, currency, change in rows
        ],
        total=total,
    )


def exchange_counts(session: Session) -> list[tuple[str, int]]:
    """Exchanges with funds, in the filter's order, and how many each lists."""
    counts = dict(
        session.execute(select(EtfSnapshot.exchange, func.count()).group_by(EtfSnapshot.exchange)).all()
    )
    return [(code, counts[code]) for code in EXCHANGES if code in counts]


def fund_details(session: Session, instrument: Instrument) -> Fund | None:
    """What the page of an ETF shows about the fund: Yahoo's profile, completed by the catalogue
    (refreshed daily, when the profile is monthly)."""
    if instrument.type != TYPE:
        return None
    p = (instrument.profile or {}).get("fund") or {}
    s = session.get(EtfSnapshot, instrument.symbol)
    in_us = s.exchange in US if s else instrument.is_us
    fee = s.expense_ratio if s else None
    dividend_yield = s.dividend_yield if s else None
    return Fund(
        exchange=s.exchange if s else None,
        leveraged=s.leveraged if s else is_leveraged(instrument.name or ""),
        expense_ratio=fee if fee is not None else p.get("expense_ratio"),
        dividend_yield=dividend_yield
        if dividend_yield is not None
        else (instrument.profile or {}).get("dividendYield"),
        family=p.get("family"),
        category=p.get("category"),
        total_assets=p.get("total_assets") if in_us else None,
        stocks=p.get("stocks"),
        bonds=p.get("bonds"),
        sectors=[FundSector(sector=name, weight=w) for name, w in p.get("sectors", [])],
        holdings=[FundHolding(**h) for h in p.get("holdings", [])],
    )
