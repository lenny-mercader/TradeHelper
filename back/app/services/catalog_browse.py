"""Browsing/searching the known stocks: the US catalogue (Massive), stocks outside the US above
500 M EUR (Yahoo screener, see services/world.py), and any other stock someone has opened.

Sector comes from `Instrument.profile` (Yahoo, loaded lazily — see services/instruments.py and
the `profiles` backfill job), so it reads "—" until populated. So does the market cap of US
stocks; for the others, the world snapshot has it.
"""

import datetime as dt
from dataclasses import dataclass
from typing import Any, Literal

from sqlalchemy import Float, case, exists, func, select
from sqlalchemy.orm import Session

from app.models import CryptoSnapshot, DailyPrice, FxRate, Instrument, UsSnapshot, WorldSnapshot
from app.services import crypto, fx

PAGE_SIZE = 50
# "Stock" types to include, ETFs excluded — vocabulary differs by source: Massive for the US
# catalog (CS, ADRC) vs. Yahoo for international instruments opened individually (EQUITY).
US_STOCK_TYPES = ("CS", "ADRC")
INTL_STOCK_TYPES = ("EQUITY",)

SECTOR = Instrument.profile["sector"].astext
# The company's country, not the listing's: set by the world job outside the US and for US
# depositary receipts it matched, else the profile's (Medtronic: Ireland), else the listing's.
COUNTRY = case(
    (
        Instrument.is_us,
        func.coalesce(Instrument.country, Instrument.profile["country"].astext, "United States"),
    ),
    else_=func.coalesce(Instrument.country, Instrument.profile["country"].astext),
)
# A US depositary receipt shown through its home listing instead (see Instrument.home_symbol).
NOT_A_SECOND_LISTING = Instrument.home_symbol.is_(None)

# Earnings per share over the last 12 months (profile); the P/E uses it with the current close,
# so it follows the price shown (like the stock page, see instruments.build_profile).
_EPS = Instrument.profile["trailingEps"].astext.cast(Float)


def _pe(close):
    return case((_EPS > 0, close.cast(Float) / _EPS), else_=None).label("pe")


# 52-week high and average daily volume from the profile (in the stock's currency / shares).
_HIGH_52W = Instrument.profile["fiftyTwoWeekHigh"].astext.cast(Float)
_AVG_VOLUME = Instrument.profile["averageVolume"].astext.cast(Float)
MIN_AVG_VOLUME = 50_000


def _from_high(close):
    """% below the 52-week high (0 at a new high, never above: the profile's high can lag)."""
    return case(
        (_HIGH_52W > 0, func.least(close.cast(Float) / _HIGH_52W * 100 - 100, 0.0)), else_=None
    ).label("from_high")


def _rel_volume(volume):
    """The session's volume over the average daily volume: 2 = twice the usual activity. Left out
    below MIN_AVG_VOLUME shares a day: on a stock that hardly trades, one order is 100 times "usual"."""
    return case((_AVG_VOLUME >= MIN_AVG_VOLUME, volume.cast(Float) / _AVG_VOLUME), else_=None).label("rel_volume")

_MARKET_CAP_RAW = Instrument.profile["marketCap"].astext.cast(Float)
_PROFILE_PRICE = Instrument.profile["currentPrice"].astext.cast(Float)


def market_cap_local(close):
    """Yahoo's market cap is as of the profile's loading (up to a month old): brought to `close`
    (the shares don't change, the price does) when the profile kept its price then."""
    return case(
        (_PROFILE_PRICE > 0, _MARKET_CAP_RAW * close.cast(Float) / _PROFILE_PRICE),
        else_=_MARKET_CAP_RAW,
    )

# A company's own currency, not the trading day: the latest known rate is accurate enough for a
# figure that is itself just a snapshot, and it lets this stay a cheap correlated subquery
# instead of joining a specific date. Mixing a Korean won market cap with a US-dollar one
# unconverted would otherwise make Samsung outrank Apple by raw digit count alone.
_LATEST_FX_RATE = (
    select(FxRate.rate)
    .where(FxRate.currency == Instrument.currency)
    .order_by(FxRate.date.desc())
    .limit(1)
    .correlate(Instrument)
    .scalar_subquery()
)
def market_cap_eur(close):
    local = market_cap_local(close)
    return case(
        (_MARKET_CAP_RAW.is_(None), None),
        (Instrument.currency == "EUR", local),
        else_=local / _LATEST_FX_RATE,
    )

Sort = Literal["change", "market_cap", "name", "from_high", "rel_volume"]


@dataclass
class CatalogRow:
    symbol: str
    name: str | None
    country: str | None
    sector: str | None
    currency: str | None
    close: float | None  # EUR
    change_percent: float | None
    market_cap: float | None  # EUR
    date: dt.date | None  # the session the price and change describe
    pe: float | None = None  # current close / trailing EPS
    from_high: float | None = None  # % below the 52-week high
    rel_volume: float | None = None  # session volume / average volume


@dataclass
class CatalogPage:
    rows: list[CatalogRow]
    total: int


@dataclass
class SessionColumns:
    """The session a snapshot's rows are read from."""

    date: Any
    close: Any
    prev_close: Any
    volume: Any

    @property
    def change(self):
        """In %, null without a previous close."""
        return case(
            (self.prev_close > 0, (self.close - self.prev_close) / self.prev_close * 100), else_=None
        )


def session_columns(model: type[UsSnapshot] | type[WorldSnapshot], closing: bool) -> SessionColumns:
    """The latest session, or with `closing` the last finished one (the latest until one is known)."""
    names = ("date", "close", "prev_close", "volume")
    if not closing:
        return SessionColumns(*(getattr(model, n) for n in names))
    known = model.settled_date.is_not(None)
    return SessionColumns(*(case((known, getattr(model, f"settled_{n}")), else_=getattr(model, n)) for n in names))


def _us_rows(closing: bool = False):
    """US rows via UsSnapshot: already has today's close/change for every catalog ticker,
    whether or not anyone has ever opened that instrument."""
    s = session_columns(UsSnapshot, closing)
    return (
        select(
            Instrument.symbol,
            Instrument.name,
            COUNTRY.label("country"),
            SECTOR.label("sector"),
            Instrument.currency,
            s.close.label("close_local"),
            s.date.label("date"),
            s.change.label("change_percent"),
            market_cap_eur(s.close).label("market_cap"),
            _pe(s.close),
            _from_high(s.close),
            _rel_volume(s.volume),
        )
        .select_from(Instrument)
        .join(UsSnapshot, UsSnapshot.symbol == Instrument.symbol)
        .where(
            Instrument.is_us,
            Instrument.type.in_(US_STOCK_TYPES),
            UsSnapshot.split.is_(False),
            NOT_A_SECOND_LISTING,
        )
    )


def _world_rows(closing: bool = False):
    """Stocks outside the US from the screener: the world snapshot has their last session and
    market cap (in their currency), whether or not anyone has opened them."""
    s = session_columns(WorldSnapshot, closing)
    cap = WorldSnapshot.market_cap.cast(Float)
    cap_eur = case((Instrument.currency == "EUR", cap), else_=cap / _LATEST_FX_RATE)
    return (
        select(
            Instrument.symbol,
            Instrument.name,
            COUNTRY.label("country"),
            SECTOR.label("sector"),
            Instrument.currency,
            s.close.label("close_local"),
            s.date.label("date"),
            s.change.label("change_percent"),
            func.coalesce(cap_eur, market_cap_eur(s.close)).label("market_cap"),
            _pe(s.close),
            _from_high(s.close),
            _rel_volume(s.volume),
        )
        .select_from(Instrument)
        .join(WorldSnapshot, WorldSnapshot.symbol == Instrument.symbol)
        .where(~Instrument.is_us)
    )


def _all_rows(closing: bool = False):
    """Every stock (cryptocurrencies have their own catalogue: see `crypto_search`)."""
    return _us_rows(closing).union_all(_world_rows(closing), _international_rows())


def _international_rows():
    """Other stocks outside the US that someone has opened (below the screener's threshold, or
    on an exchange it doesn't cover): the latest two DailyPrice rows give the close/change, the
    same way the stock page itself does."""
    ranked = (
        select(
            DailyPrice.symbol,
            DailyPrice.date,
            DailyPrice.close,
            DailyPrice.volume,
            func.row_number()
            .over(partition_by=DailyPrice.symbol, order_by=DailyPrice.date.desc())
            .label("rank"),
        )
        .join(Instrument, Instrument.symbol == DailyPrice.symbol)
        .where(
            ~Instrument.is_us,
            Instrument.type.in_(INTL_STOCK_TYPES),
            ~exists().where(WorldSnapshot.symbol == Instrument.symbol),
        )
        .subquery()
    )
    latest = ranked.alias("latest")
    previous = ranked.alias("previous")
    change = case(
        (previous.c.close > 0, (latest.c.close - previous.c.close) / previous.c.close * 100),
        else_=None,
    )
    return (
        select(
            Instrument.symbol,
            Instrument.name,
            COUNTRY.label("country"),
            SECTOR.label("sector"),
            Instrument.currency,
            latest.c.close.label("close_local"),
            latest.c.date,
            change.label("change_percent"),
            market_cap_eur(latest.c.close).label("market_cap"),
            _pe(latest.c.close),
            _from_high(latest.c.close),
            _rel_volume(latest.c.volume),
        )
        .select_from(Instrument)
        .join(latest, (latest.c.symbol == Instrument.symbol) & (latest.c.rank == 1))
        .outerjoin(previous, (previous.c.symbol == Instrument.symbol) & (previous.c.rank == 2))
    )


def search(
    session: Session,
    *,
    q: str | None = None,
    countries: list[str] | None = None,
    sector: str | None = None,
    min_change: float | None = None,
    max_change: float | None = None,
    min_cap: float | None = None,
    max_cap: float | None = None,
    min_pe: float | None = None,
    max_pe: float | None = None,
    max_from_high: float | None = None,
    min_rel_volume: float | None = None,
    sort: Sort = "market_cap",
    descending: bool = True,
    page: int = 1,
    closing: bool = False,
) -> CatalogPage:
    union = _all_rows(closing).subquery()
    stmt = select(union)

    if q:
        pattern = f"%{q.strip()}%"
        # A US receipt's symbol (TSM) finds its company's home listing (2330.TW), shown instead.
        receipt_of = select(Instrument.home_symbol).where(
            Instrument.home_symbol.is_not(None), Instrument.symbol.ilike(pattern)
        )
        stmt = stmt.where(
            union.c.symbol.ilike(pattern)
            | union.c.name.ilike(pattern)
            | union.c.symbol.in_(receipt_of)
        )
    if countries:
        stmt = stmt.where(union.c.country.in_(countries))
    if sector:
        stmt = stmt.where(union.c.sector == sector)
    if min_change is not None:
        stmt = stmt.where(union.c.change_percent >= min_change)
    if max_change is not None:
        stmt = stmt.where(union.c.change_percent <= max_change)
    # Pro mode's screener: market cap in EUR, P/E (only stocks with positive earnings match).
    if min_cap is not None:
        stmt = stmt.where(union.c.market_cap >= min_cap)
    if max_cap is not None:
        stmt = stmt.where(union.c.market_cap <= max_cap)
    if min_pe is not None:
        stmt = stmt.where(union.c.pe >= min_pe)
    if max_pe is not None:
        stmt = stmt.where(union.c.pe <= max_pe)
    # Within this many % of the 52-week high (5: at most 5 % below it).
    if max_from_high is not None:
        stmt = stmt.where(union.c.from_high >= -max_from_high)
    if min_rel_volume is not None:
        stmt = stmt.where(union.c.rel_volume >= min_rel_volume)

    total = session.scalar(select(func.count()).select_from(stmt.subquery())) or 0

    order_column = {
        "change": union.c.change_percent,
        "market_cap": union.c.market_cap,
        "name": union.c.name,
        "from_high": union.c.from_high,
        "rel_volume": union.c.rel_volume,
    }[sort]
    # NULLS LAST regardless of direction: unfilled market cap/sector shouldn't dominate the top.
    order = order_column.desc().nulls_last() if descending else order_column.asc().nulls_last()
    stmt = stmt.order_by(order, union.c.symbol).offset((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)

    page_rows = session.execute(stmt).all()

    # EUR conversion: the rates of every currency on this page, in one query.
    converters = fx.converters(session, {r.currency for r in page_rows if r.currency})

    rows = [
        CatalogRow(
            symbol=r.symbol,
            name=r.name,
            country=r.country,
            sector=r.sector,
            currency=r.currency,
            close=converters[r.currency].to_eur(float(r.close_local), r.date)
            if r.currency and r.close_local is not None
            else None,
            change_percent=r.change_percent,
            market_cap=r.market_cap,
            pe=r.pe,
            from_high=r.from_high,
            rel_volume=r.rel_volume,
            date=r.date,
        )
        for r in page_rows
    ]
    return CatalogPage(rows=rows, total=total)


def facets(session: Session) -> dict[str, list[str]]:
    """Countries and sectors actually present, for the filter checkboxes/dropdown."""
    union = _all_rows().subquery()
    countries = session.scalars(
        select(union.c.country).where(union.c.country.is_not(None)).distinct().order_by(union.c.country)
    ).all()
    sectors = session.scalars(
        select(union.c.sector)
        # A loaded-but-empty profile (failed fetch) can leave sector as "" rather than absent.
        .where(union.c.sector.is_not(None), union.c.sector != "")
        .distinct()
        .order_by(union.c.sector)
    ).all()
    return {"countries": list(countries), "sectors": list(sectors)}


CryptoSort = Literal["rank", "change", "name", "volume"]


def sorted_missing_last(items, key, descending: bool) -> list:
    """Sorted by `key`, the items without a value (None) last whichever the direction."""
    present = sorted((i for i in items if key(i) is not None), key=key, reverse=descending)
    return present + [i for i in items if key(i) is None]


@dataclass
class CryptoRow:
    rank: int  # by market cap, 1 = largest
    symbol: str
    name: str | None
    close: float | None  # EUR
    close_local: float  # USD
    change_percent: float | None  # over the last complete UTC day
    market_cap: float | None  # EUR
    volume: float | None  # EUR traded over that day
    pegged: bool  # stablecoin, or a wrapped or staked copy of another coin


@dataclass
class CryptoPage:
    rows: list[CryptoRow]
    total: int
    date: dt.date | None


def crypto_search(
    session: Session,
    *,
    q: str | None = None,
    hide_pegged: bool = False,
    sort: CryptoSort = "rank",
    descending: bool = False,
    page: int = 1,
) -> CryptoPage:
    """The cryptocurrency catalogue: the crypto job's snapshot, largest first by default."""
    change = case(
        (
            CryptoSnapshot.prev_close > 0,
            (CryptoSnapshot.close - CryptoSnapshot.prev_close) / CryptoSnapshot.prev_close * 100,
        ),
        else_=None,
    )
    # Yahoo gives a coin's daily volume as the US dollars traded (not a number of coins).
    stmt = select(Instrument.symbol, Instrument.name, CryptoSnapshot, change.label("change")).join(
        CryptoSnapshot, CryptoSnapshot.symbol == Instrument.symbol
    )
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(Instrument.symbol.ilike(pattern) | Instrument.name.ilike(pattern))
    rows = session.execute(stmt).all()
    if hide_pegged:
        rows = [r for r in rows if not crypto.is_pegged(r.symbol)]

    key = {
        "rank": lambda r: r.CryptoSnapshot.rank,
        "change": lambda r: r.change,
        "name": lambda r: (r.name or r.symbol).lower(),
        "volume": lambda r: r.CryptoSnapshot.volume,
    }[sort]
    ordered = sorted_missing_last(rows, key, descending)
    page_rows = ordered[(page - 1) * PAGE_SIZE : page * PAGE_SIZE]

    usd = fx.Converter(session, "USD")
    out = []
    for r in page_rows:
        snap = r.CryptoSnapshot
        out.append(
            CryptoRow(
                rank=snap.rank,
                symbol=r.symbol,
                name=r.name,
                close=usd.to_eur(float(snap.close), snap.date),
                close_local=float(snap.close),
                change_percent=float(r.change) if r.change is not None else None,
                market_cap=usd.to_eur(float(snap.market_cap), snap.date) if snap.market_cap else None,
                volume=usd.to_eur(float(snap.volume), snap.date) if snap.volume else None,
                pegged=crypto.is_pegged(r.symbol),
            )
        )
    newest = max((r.CryptoSnapshot.date for r in rows), default=None)
    return CryptoPage(rows=out, total=len(ordered), date=newest)
