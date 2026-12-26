"""Stocks outside the US, from Yahoo's screener (one call per 250 stocks per exchange).

The job lists every stock above MIN_MARKET_CAP_EUR on each exchange below, keeps one listing per
company, and stores them as instruments (country from the exchange) with their latest session in
`world_snapshot`, for the catalogue. History, intraday charts and profiles load on demand like
any Yahoo symbol (services/instruments).

Exchanges like Xetra, London, Vienna, Zurich or Toronto also list many foreign companies (Apple,
Toyota...). One listing is kept per company name: none if the company is a US common stock
(Massive's catalogue covers it), otherwise its most traded listing, which is its home market.
"""

import datetime as dt
import re
import unicodedata
from dataclasses import dataclass
from decimal import Decimal
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.models import FxRate, Instrument, WorldSnapshot
from app.providers import yahoo
from app.providers.common import ProviderError
from app.services import fx
from app.services.upsert import upsert

MIN_MARKET_CAP_EUR = 500e6


@dataclass(frozen=True)
class Exchange:
    code: str  # Yahoo screener exchange code
    country: str  # English, like Yahoo profiles (the catalogue's country filter)
    currency: str  # major unit of its quotes
    # Lists many foreign companies in its own currency (Xetra, Vienna): keep only those that
    # report in it too. Not for London, Zurich or Toronto, where many home companies report in USD.
    home_reporting_only: bool = False


EXCHANGES = [
    Exchange("PAR", "France", "EUR"),
    Exchange("AMS", "Netherlands", "EUR"),
    Exchange("MIL", "Italy", "EUR"),
    Exchange("MCE", "Spain", "EUR"),
    Exchange("BRU", "Belgium", "EUR"),
    Exchange("LIS", "Portugal", "EUR"),
    Exchange("ISE", "Ireland", "EUR"),
    Exchange("VIE", "Austria", "EUR", home_reporting_only=True),
    Exchange("GER", "Germany", "EUR", home_reporting_only=True),
    Exchange("LSE", "United Kingdom", "GBP"),
    Exchange("EBS", "Switzerland", "CHF"),
    Exchange("STO", "Sweden", "SEK"),
    Exchange("CPH", "Denmark", "DKK"),
    Exchange("HEL", "Finland", "EUR"),
    Exchange("OSL", "Norway", "NOK"),
    Exchange("JPX", "Japan", "JPY"),
    Exchange("HKG", "Hong Kong", "HKD"),
    Exchange("KSC", "South Korea", "KRW"),
    Exchange("KOE", "South Korea", "KRW"),
    Exchange("TAI", "Taiwan", "TWD"),
    Exchange("TWO", "Taiwan", "TWD"),
    Exchange("NSI", "India", "INR"),
    Exchange("SES", "Singapore", "SGD"),
    Exchange("TOR", "Canada", "CAD"),
    Exchange("ASX", "Australia", "AUD"),
]

# Words that differ between listings of one company ("Toyota Motor Corporation" vs "Toyota
# Motor Corp"): legal forms and share classes. Kept: words like "holdings" or "group", which
# often tell two different companies apart.
_NOISE = {
    "inc", "incorporated", "corp", "corporation", "co", "company", "ltd", "limited", "plc",
    "sa", "ag", "nv", "se", "spa", "ab", "asa", "as", "oyj", "kgaa", "bhd", "tbk", "the",
    "class", "a", "b", "c", "common", "stock", "share", "shares", "ordinary", "registered",
    "and", "new", "reit", "subordinate", "voting", "depositary", "adr", "ads",
}


def company_key(name: str) -> str:
    """Comparable form of a company name: no accents, punctuation, legal form or share class."""
    text = unicodedata.normalize("NFKD", name)
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    text = re.sub(r"\(.*?\)", " ", text)
    text = text.replace("&", " and ")
    # "S.A.", "N.V.", "p.l.c.", "A/S": one word each, so the legal-form list catches them.
    text = text.replace(".", "").replace("/", "")
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return " ".join(w for w in text.split() if w not in _NOISE)


# Where a depositary receipt's own description starts: "Toyota Motor Corporation American
# Depositary Shares (Each representing ten Ordinary Shares)", "SAP SE Sponsored ADR"...
_RECEIPT_WORDS = re.compile(r"\b(american depositary|sponsored|each represent|ads\b|adr\b)", re.IGNORECASE)


def receipt_company_key(name: str) -> str:
    """company_key of a US depositary receipt's company, without the receipt's own description."""
    return _linking_key(_RECEIPT_WORDS.split(name, maxsplit=1)[0])


def _linking_key(name: str) -> str:
    """company_key keeping words in brackets: "Banco Santander (Brasil)" is not Banco Santander."""
    return company_key(name.replace("(", " ").replace(")", " "))


# Latin American companies quoted in Madrid (Latibex: XVALO.MC for Vale): not their home exchange.
_LATIBEX = re.compile(r"^X[A-Z]+\.MC$")


@dataclass
class Candidate:
    symbol: str
    name: str
    exchange_name: str | None
    currency: str
    country: str
    date: dt.date
    close: Decimal
    prev_close: Decimal | None
    volume: int | None
    market_cap: Decimal
    turnover_eur: float  # close * volume, to pick a company's main listing
    priority: int  # order in EXCHANGES, for ties
    session_over: bool = True  # `close` is a closing price, not one of a session still trading


def _units_per_eur(session: Session, currency: str) -> float | None:
    if currency == "EUR":
        return 1.0
    rate = session.scalar(
        select(FxRate.rate).where(FxRate.currency == currency).order_by(FxRate.date.desc()).limit(1)
    )
    return float(rate) if rate else None


def _candidate(q: dict[str, Any], ex: Exchange, priority: int, units_per_eur: float) -> Candidate | None:
    """A real stock above the size threshold, or None (bonds listed as equities, no data...)."""
    name = q.get("longName") or q.get("shortName")
    price, cap = q.get("regularMarketPrice"), q.get("marketCap")
    if q.get("quoteType") != "EQUITY" or not name or not price or not cap:
        return None  # e.g. bonds: the screener lists them as equities, without a market cap
    currency, divisor = yahoo.normalize_currency(q.get("currency"))
    if currency != ex.currency:
        return None  # a quote in another currency (dual-currency lines)
    if ex.home_reporting_only and q.get("financialCurrency") not in (None, ex.currency):
        return None  # e.g. General Electric or Reliance Industries on Xetra or Vienna
    market_cap = float(cap)  # already in the major unit (GBP for pence-quoted London stocks)
    if market_cap / units_per_eur < MIN_MARKET_CAP_EUR:
        return None
    tz = q.get("exchangeTimezoneName")
    when = q.get("regularMarketTime")
    day = (
        dt.datetime.fromtimestamp(when, ZoneInfo(tz) if tz else dt.UTC).date()
        if isinstance(when, (int, float))
        else dt.date.today()
    )
    close = Decimal(str(price)) / divisor
    prev = q.get("regularMarketPreviousClose")
    volume = q.get("regularMarketVolume")
    return Candidate(
        symbol=q["symbol"],
        name=name.strip(),
        exchange_name=q.get("fullExchangeName"),
        currency=currency,
        country=ex.country,
        date=day,
        close=close,
        prev_close=Decimal(str(prev)) / divisor if prev else None,
        volume=int(volume) if volume else None,
        market_cap=Decimal(str(round(market_cap, 2))),
        turnover_eur=float(close) * (volume or 0) / units_per_eur,
        priority=priority,
        session_over=yahoo.session_over(q),
    )


def _pick_listings(candidates: list[Candidate], us_names: set[str]) -> tuple[list[Candidate], int]:
    """One listing per company: none for US common stocks, else its most traded one."""
    best: dict[str, Candidate] = {}
    for c in candidates:
        key = company_key(c.name) or c.symbol
        if key in us_names:
            continue
        kept = best.get(key)
        if kept is None or (c.turnover_eur, -c.priority) > (kept.turnover_eur, -kept.priority):
            best[key] = c
    return list(best.values()), len(candidates) - len(best)


def link_receipts(receipts: list[tuple[str, str]], kept: list[Candidate]) -> dict[str, Candidate]:
    """US depositary receipts (symbol, name) matched to their company's home listing."""
    home = {_linking_key(c.name): c for c in kept if not _LATIBEX.match(c.symbol)}
    links = {}
    for symbol, name in receipts:
        key = receipt_company_key(name)
        if key and key in home:
            links[symbol] = home[key]
    return links


def _link_receipts(session: Session, kept: list[Candidate]) -> int:
    """Points each US depositary receipt to its company's home listing (and country), so the
    company shows once, where it is based. Unmatched receipts keep their US listing."""
    receipts = session.scalars(select(Instrument).where(Instrument.is_us, Instrument.type == "ADRC")).all()
    links = link_receipts([(r.symbol, r.name or "") for r in receipts], kept)
    for r in receipts:
        match = links.get(r.symbol)
        r.home_symbol = match.symbol if match else None
        r.country = match.country if match else None
    return len(links)


def refresh_world(session: Session) -> str:
    us_names = {
        company_key(n)
        for n in session.scalars(
            select(Instrument.name).where(Instrument.is_us, Instrument.type == "CS")
        )
        if n
    }
    candidates: list[Candidate] = []
    errors: list[str] = []
    for priority, ex in enumerate(EXCHANGES):
        try:
            fx.ensure_currency(session, ex.currency)
            units = _units_per_eur(session, ex.currency)
            if not units:
                raise ProviderError(f"no {ex.currency} rate")
            for q in yahoo.screen_exchange(ex.code, MIN_MARKET_CAP_EUR * units):
                c = _candidate(q, ex, priority, units)
                if c:
                    candidates.append(c)
        except ProviderError as exc:
            session.rollback()
            errors.append(f"{ex.code}: {exc}")

    kept, duplicates = _pick_listings(candidates, us_names)
    upsert(
        session,
        Instrument,
        [
            {
                "symbol": c.symbol,
                "name": c.name,
                "exchange": c.exchange_name,
                "currency": c.currency,
                "type": "EQUITY",
                "is_us": False,
                "country": c.country,
            }
            for c in kept
        ],
        ("symbol",),
        # Descriptive fields only: history and profile columns are left alone.
        ("name", "exchange", "currency", "type", "country"),
    )
    upsert(
        session,
        WorldSnapshot,
        [
            {
                "symbol": c.symbol,
                "date": c.date,
                "close": c.close,
                "prev_close": c.prev_close,
                "volume": c.volume,
                "market_cap": c.market_cap,
            }
            for c in kept
        ],
        ("symbol",),
        ("date", "close", "prev_close", "volume", "market_cap"),
    )
    # The last finished session stays there while the next one trades.
    settled = [
        {
            "symbol": c.symbol,
            "settled_date": c.date,
            "settled_close": c.close,
            "settled_prev_close": c.prev_close,
            "settled_volume": c.volume,
        }
        for c in kept
        if c.session_over
    ]
    if settled:
        session.execute(update(WorldSnapshot), settled)
    if not errors:
        # Below the threshold now, delisted, or a duplicate: out of the catalogue. Kept when an
        # exchange failed, so one Yahoo hiccup doesn't empty a whole country.
        session.execute(delete(WorldSnapshot).where(WorldSnapshot.symbol.not_in([c.symbol for c in kept])))
        # Only from a complete list: a failed exchange would unlink its companies' receipts.
        linked = _link_receipts(session, kept)
    session.commit()

    summary = f"{len(kept)} stocks from {len(EXCHANGES) - len(errors)} exchanges, {duplicates} duplicate listings dropped"
    if errors:
        # Some exchanges timing out (Yahoo hiccups) is not a failed run: the others are fresh and
        # the next run catches up. Only a run that loaded nothing fails the job.
        status = "error" if not kept else "warning"
        return f"{status}: {summary}; {'; '.join(errors)}"
    return f"ok: {summary}, {linked} US depositary receipts linked to their home listing"
