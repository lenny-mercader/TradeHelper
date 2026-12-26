"""The market bar's changing part: a few of the most traded stocks, ETFs and cryptocurrencies.

Popular means money traded in a day, the one measure stocks, ETFs and coins share. The number of
trades is only known for US listings, is missing for the stocks the intraday job updates (Apple,
Nvidia...), and mostly brings up speculative micro-caps.

Each kind keeps its share of the bar (DRAWS); which ones show is drawn at random among the most
traded, the first ones more often, and drawn again every REDRAW seconds. Same draw for everyone:
prices are then fetched once, whatever the number of visitors.
"""

import logging
import random
import re
import time
from dataclasses import dataclass

from sqlalchemy import Float, func, select
from sqlalchemy.orm import Session

from app.models import CryptoSnapshot, EtfSnapshot, Instrument, UsSnapshot, WorldSnapshot
from app.services import crypto, etf, live
from app.services.catalog_browse import _LATEST_FX_RATE, NOT_A_SECOND_LISTING, session_columns
from app.services.market import _tradable_snapshot
from app.services.memo import ttl_cache

log = logging.getLogger(__name__)

REDRAW = 300  # seconds
# The lists follow daily figures. Kept for hours so the bar, read every minute, lets the free Neon
# database sleep.
POOL_TTL = 6 * 3600
EUROPEAN_CURRENCIES = ("EUR", "CHF", "GBP", "SEK", "DKK", "NOK")
MAX_COIN_RANK = 45  # by market cap: beyond, tokens traded a lot for a few days
MAX_LABEL = 26
# Names the catalogue spells its own way.
KNOWN_AS = {"AMZN": "Amazon", "AMD": "AMD", "META": "Meta", "NFLX": "Netflix", "SPCX": "SpaceX", "APP": "AppLovin"}

# How many of each list are shown. Europe has its own lists: US volumes would leave it no room.
DRAWS = {"stock_us": 3, "stock_eu": 1, "etf_us": 2, "etf_eu": 1, "crypto": 2}
SIZES = {"stock_us": 30, "stock_eu": 15, "etf_us": 25, "etf_eu": 12, "crypto": 12}
# Kinds alternate along the bar, so that the first ones on screen are already a mix.
ORDER = ("stock_us", "etf_us", "crypto", "stock_eu", "etf_eu", "crypto", "stock_us", "etf_us", "stock_us")


@dataclass(frozen=True)
class Pick:
    symbol: str
    name: str  # the full one
    label: str  # short, for the bar


_SHARE_CLASS = re.compile(
    r",?\s+(\(.*|Class [A-Z]\b.*|Common (Stock|Shares)\b.*|Capital Stock\b.*|Ordinary Shares\b.*"
    r"|American Depositary\b.*|Subordinate\b.*)$",
    re.IGNORECASE,
)
_LEGAL_FORM = re.compile(
    r"(,?\s+|,)(Inc|Incorporated|Corp|Corporation|Co|Company|Ltd|Limited|PLC|SE|AG|SA|S\.A|SpA|S\.p\.A|NV|N\.V"
    r"|AB|ASA|A/S|KGaA|Holdings?|PBC|Aktiengesellschaft|& Co|Société anonyme)\.?$",
    re.IGNORECASE,
)
_FUND_FORM = re.compile(r",?\s+(UCITS|ETF|ETC|ETN|Trust|Fund|Series \d)\b.*$", re.IGNORECASE)


def label(symbol: str, name: str | None, fund: bool = False) -> str:
    """"Tesla, Inc. Common Stock" -> "Tesla"; the ticker when the name stays too long."""
    if symbol in KNOWN_AS:
        return KNOWN_AS[symbol]
    short = (name or "").strip()
    if fund:
        short = _FUND_FORM.sub("", short)
    else:
        short = _SHARE_CLASS.sub("", short)
        while (cut := _LEGAL_FORM.sub("", short)) != short:
            short = cut
    if short.isupper():
        short = " ".join(w.title() if len(w) > 4 else w for w in short.split())
    return short if 0 < len(short) <= MAX_LABEL else symbol


def _picks(rows, size: int, fund: bool = False) -> list[Pick]:
    """The first `size`, one per name (Alphabet has two share classes, a fund many listings)."""
    out: dict[str, Pick] = {}
    for symbol, name in rows:
        short = label(symbol, name, fund)
        out.setdefault(short.lower(), Pick(symbol, name or symbol, short))
    return list(out.values())[:size]


@ttl_cache(POOL_TTL, keep=lambda pools: all(pools.values()))
def pools(session: Session) -> dict[str, list[Pick]]:
    """The most traded of each kind, most traded first."""

    def first(query, size: int, fund: bool = False) -> list[Pick]:
        # Three times more: the same names and the pegged coins are taken out after.
        return _picks(session.execute(query.limit(size * 3)).all(), size, fund)

    # The last finished session: early in the day, the one in progress has hardly traded yet.
    us = _tradable_snapshot(closing=True)
    s = session_columns(UsSnapshot, True)
    us = us.with_only_columns(Instrument.symbol, Instrument.name).where(NOT_A_SECOND_LISTING)
    w = session_columns(WorldSnapshot, True)
    traded = w.close.cast(Float) * w.volume
    europe = (
        select(Instrument.symbol, Instrument.name)
        .join(WorldSnapshot, WorldSnapshot.symbol == Instrument.symbol)
        .where(~Instrument.is_us, Instrument.currency.in_(EUROPEAN_CURRENCIES), w.volume > 0)
        .order_by((traded / func.coalesce(_LATEST_FX_RATE, 1)).desc())
    )
    funds = (
        select(Instrument.symbol, Instrument.name)
        .join(EtfSnapshot, EtfSnapshot.symbol == Instrument.symbol)
        .where(
            EtfSnapshot.leveraged.is_(False),
            EtfSnapshot.turnover_eur.is_not(None),
            # The bar already opens with the S&P 500, and its many trackers top every list.
            Instrument.name.not_ilike("%S&P 500%"),
            Instrument.symbol.not_in([opens for _, _, opens in live.MACRO]),
            # London's lines of foreign funds (0YIK.L), a code nobody would recognise.
            Instrument.symbol.not_like("0%"),
        )
        .order_by(EtfSnapshot.turnover_eur.desc())
    )
    coins = session.execute(
        select(Instrument.symbol, Instrument.name)
        .join(CryptoSnapshot, CryptoSnapshot.symbol == Instrument.symbol)
        .where(CryptoSnapshot.rank <= MAX_COIN_RANK, CryptoSnapshot.volume.is_not(None))
        .order_by(CryptoSnapshot.volume.desc())
    ).all()
    return {
        "stock_us": first(us.order_by((s.close * s.volume).desc()), SIZES["stock_us"]),
        "stock_eu": first(europe, SIZES["stock_eu"]),
        "etf_us": first(funds.where(EtfSnapshot.exchange.in_(etf.US)), SIZES["etf_us"], fund=True),
        "etf_eu": first(funds.where(EtfSnapshot.exchange.in_(etf.EUROPE)), SIZES["etf_eu"], fund=True),
        "crypto": _picks([c for c in coins if not crypto.is_pegged(c.symbol)], SIZES["crypto"]),
    }


def draw(pool: list[Pick], rng: random.Random) -> list[Pick]:
    """The pool in a random order where the most traded tend to come first."""
    return [p for _, p in sorted(((rng.random() ** (rank**0.5), p) for rank, p in enumerate(pool, 1)), key=lambda x: -x[0])]


@dataclass
class BarItem:
    quote: live.MacroQuote
    kind: str  # "index", "stock", "etf" or "crypto"
    opens: str  # the page a click opens
    name: str | None = None
    label: str | None = None


# The bar opens with an index, then a stock, an ETF and a coin, then the next index: even a narrow
# screen shows the mix. The other markets close it.
GROUP = 3


def bar(session: Session, now: float | None = None) -> list[BarItem]:
    try:
        lists = pools(session)
    except Exception:  # the bar is on every page: without the database, the indices still show
        log.exception("market bar: no popular list")
        session.rollback()
        lists = {}
    rng = random.Random(int((time.time() if now is None else now) // REDRAW))
    drawn = {kind: draw(lists.get(kind, []), rng) for kind in DRAWS}

    indices = [(id_, symbol) for id_, symbol, _ in live.MACRO]
    chosen = [(p.symbol, p.symbol) for kind, n in DRAWS.items() for p in drawn[kind][:n]]
    found = {q.id: q for q in live.raw_quotes(indices + chosen)}
    # Yahoo had no price for one: the next of its kind takes its place, so each keeps its share.
    spare = [
        (p.symbol, p.symbol)
        for kind, n in DRAWS.items()
        if (missing := sum(p.symbol not in found for p in drawn[kind][:n]))
        for p in drawn[kind][n : n + missing]
    ]
    if spare:
        found |= {q.id: q for q in live.raw_quotes(spare)}
    shown = {kind: iter([p for p in drawn[kind] if p.symbol in found][:n]) for kind, n in DRAWS.items()}

    popular = [
        BarItem(found[p.symbol], kind.split("_")[0], p.symbol, p.name, p.label)
        for kind in ORDER
        if (p := next(shown[kind], None)) is not None
    ]
    taken = {i.opens for i in popular}
    markets = [
        BarItem(found[id_], "crypto" if id_ == "bitcoin" else "index", opens)
        for id_, _, opens in live.MACRO
        if id_ in found and opens not in taken
    ]
    out: list[BarItem] = []
    while popular:
        out += markets[:1] + popular[:GROUP]
        markets, popular = markets[1:], popular[GROUP:]
    return out + markets
