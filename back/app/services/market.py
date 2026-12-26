"""Whole US market from one Massive grouped call per day."""

import datetime as dt

from sqlalchemy import Float, String, case, func, literal, null, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import CryptoSnapshot, DailyPrice, Instrument, UsSnapshot, WorldSnapshot
from app.providers.common import Bar, NotAvailableYetError
from app.providers.massive import MassiveClient
from app.services import crypto, fx
from app.services.catalog_browse import (
    _LATEST_FX_RATE,
    COUNTRY,
    market_cap_eur,
    market_cap_local,
    NOT_A_SECOND_LISTING,
    SECTOR,
    session_columns,
)
from app.services.instruments import save_bars

# How far back to look for the last trading day (weekends, holidays, data not published yet).
LOOKBACK_DAYS = 6

# Longest acceptable hole between an opened instrument's last bar and the new session
# (a long weekend); beyond that, nights were missed and the history must be reloaded.
MAX_GAP = dt.timedelta(days=5)

# Movers: ignore penny stocks and illiquid tickers.
MIN_PRICE = 1
MIN_VOLUME = 200_000


def _last_trading_day(massive: MassiveClient, before: dt.date) -> tuple[dt.date, list[Bar]] | None:
    for back in range(LOOKBACK_DAYS):
        day = before - dt.timedelta(days=back)
        if day.weekday() >= 5:
            continue
        try:
            bars = massive.grouped_daily(day)
        except NotAvailableYetError:
            continue  # today's session before midnight New York time: try the previous one
        if bars:
            return day, bars
    return None


def _store_snapshot(session: Session, bars: list[Bar]) -> None:
    """Upsert, keeping the previous close when the date moves forward."""
    for i in range(0, len(bars), 5000):
        stmt = insert(UsSnapshot).values([{**b, "prev_close": None, "live": False} for b in bars[i : i + 5000]])
        newer = UsSnapshot.date < stmt.excluded.date
        stmt = stmt.on_conflict_do_update(
            index_elements=["symbol"],
            set_={
                "prev_close": case((newer, UsSnapshot.close), else_=UsSnapshot.prev_close),
                **{
                    c: stmt.excluded[c]
                    for c in ("date", "open", "high", "low", "close", "volume", "transactions", "live")
                },
            },
        )
        session.execute(stmt)


def refresh_snapshot(
    session: Session, massive: MassiveClient
) -> tuple[str, dt.date | None, set[str]]:
    """Store the latest US session. Returns (status, day, opened symbols updated from it)."""
    found = _last_trading_day(massive, dt.date.today())
    if not found:
        return "error: no US trading day found in the last days", None, set()
    day, bars = found

    # Final sessions only: the intraday job's live rows already carry today's date.
    current = session.scalar(select(func.max(UsSnapshot.date)).where(UsSnapshot.live.is_(False)))
    if current != day:
        # prev_close must be the session right before `day`. On the first run, or after missed
        # nights (failed or skipped runs), the stored snapshot is older than that: store the
        # previous session first, or the "daily" change would span every missed day.
        previous = _last_trading_day(massive, day - dt.timedelta(days=1))
        if previous and previous[0] != current:
            _store_snapshot(session, previous[1])
            current = previous[0]
        _store_snapshot(session, bars)
    # Final bars: the last finished session, whatever the next one brings.
    session.execute(
        update(UsSnapshot)
        .where(UsSnapshot.live.is_(False), UsSnapshot.settled_date.is_distinct_from(UsSnapshot.date))
        .values(
            settled_date=UsSnapshot.date,
            settled_close=UsSnapshot.close,
            settled_prev_close=UsSnapshot.prev_close,
            settled_volume=UsSnapshot.volume,
        )
    )

    # Splits since the previous session (at least those executed on the session day itself):
    # flagged so movers skip them, as raw close vs prev_close jumps by the split ratio.
    split_start = current + dt.timedelta(days=1) if current and current < day else day
    split_symbols = massive.splits(split_start, day)
    session.execute(update(UsSnapshot).values(split=UsSnapshot.symbol.in_(split_symbols)))

    # Append the day to opened US instruments whose history is complete and continuous.
    # The others (gap, split, never fully loaded) are reloaded from Yahoo/Massive by the caller.
    last_dates = session.execute(
        select(Instrument.symbol, Instrument.history_loaded_at, func.max(DailyPrice.date))
        .outerjoin(DailyPrice, DailyPrice.symbol == Instrument.symbol)
        .where(Instrument.history_checked_on.is_not(None), Instrument.is_us)
        .group_by(Instrument.symbol, Instrument.history_loaded_at)
    ).all()
    covered = {
        symbol
        for symbol, loaded_at, last in last_dates
        if loaded_at is not None
        and last is not None
        and day - last <= MAX_GAP
        and symbol not in split_symbols
    }
    save_bars(session, [b for b in bars if b["symbol"] in covered])
    # A split makes the stored (split-adjusted) history stale: force a full reload.
    session.execute(
        update(Instrument)
        .where(Instrument.symbol.in_(split_symbols), Instrument.history_loaded_at.is_not(None))
        .values(history_loaded_at=None)
    )
    session.commit()
    fx.ensure_currency(session, "USD")
    return f"ok: {len(bars)} tickers on {day.isoformat()}", day, covered


def _tradable_snapshot(closing: bool = False):
    """Liquid, non-split US common stocks/ADRs with a known previous close, in the latest session.

    A ticker missing from the latest session (halted, delisted, renamed) keeps its row with an
    older date: its move is not today's, so it stays out of the movers and the map."""
    s = session_columns(UsSnapshot, closing)
    change = (s.close - s.prev_close) / s.prev_close
    latest = select(func.max(s.date)).scalar_subquery()
    return (
        select(
            UsSnapshot.symbol,
            s.date.label("date"),
            s.close.label("close"),
            s.volume.label("volume"),
            Instrument.name,
            change.label("change"),
        )
        .join(Instrument, Instrument.symbol == UsSnapshot.symbol)
        .where(
            s.date == latest,
            s.prev_close.is_not(None),
            s.prev_close > 0,
            UsSnapshot.split.is_(False),
            s.close >= MIN_PRICE,
            s.volume >= MIN_VOLUME,
            Instrument.type.in_(("CS", "ADRC")),
        )
    )


def movers(session: Session, limit: int = 10, closing: bool = False) -> dict[str, list[dict]]:
    base = _tradable_snapshot(closing)
    usd = fx.Converter(session, "USD")

    def rows(order) -> list[dict]:
        out = []
        for r in session.execute(base.order_by(order).limit(limit)):
            out.append(
                {
                    "symbol": r.symbol,
                    "name": r.name,
                    "date": r.date,
                    "close": usd.to_eur(float(r.close), r.date),
                    "close_local": float(r.close),
                    "currency": "USD",
                    "change_percent": float(r.change) * 100,
                    "volume": r.volume,
                }
            )
        return out

    change = base.selected_columns.change
    return {"gainers": rows(change.desc()), "losers": rows(change.asc())}


# Below this many stocks with a market cap (profiles not backfilled yet), rank by dollar volume.
MIN_MARKET_CAP_TILES = 30


def heatmap(session: Session, limit: int = 100, closing: bool = False) -> tuple[str, list[dict]]:
    """The `limit` largest liquid US stocks, sized by market cap and grouped by sector (Yahoo
    profiles, see the `profiles` backfill job).

    Falls back to dollar volume (close * volume) as the size while too few profiles have a
    market cap, so the heatmap still shows something on a fresh database. Returns the size
    basis ("market_cap" or "dollar_volume") and the tiles.
    """
    base = _tradable_snapshot(closing)
    s = session_columns(UsSnapshot, closing)
    dollar_volume = (s.close * s.volume).label("dollar_volume")
    market_cap = market_cap_local(s.close).label("market_cap")
    sector = Instrument.profile["sector"].astext.label("sector")
    query = base.add_columns(dollar_volume, market_cap, sector)
    usd = fx.Converter(session, "USD")

    rows = session.execute(
        query.where(market_cap.is_not(None)).order_by(market_cap.desc()).limit(limit)
    ).all()
    basis = "market_cap"
    if len(rows) < min(MIN_MARKET_CAP_TILES, limit):
        rows = session.execute(query.order_by(dollar_volume.desc()).limit(limit)).all()
        basis = "dollar_volume"

    return basis, [
        {
            "symbol": r.symbol,
            "name": r.name,
            "close": usd.to_eur(float(r.close), r.date),
            "close_local": float(r.close),
            "currency": "USD",
            "change_percent": float(r.change) * 100,
            "volume": r.volume,
            "dollar_volume": float(r.dollar_volume),
            # USD, like the snapshot prices (an EUR figure would just rescale every tile).
            "market_cap": float(r.market_cap) if r.market_cap is not None else None,
            "sector": r.sector or None,
            "country": US_COUNTRY,
        }
        for r in rows
    ]


US_COUNTRY = "United States"


def _world_candidates(closing: bool = False):
    """Every stock with a last session and a market cap in EUR: liquid US stocks (US snapshot,
    profile market cap) and the stocks outside the US (world snapshot). One row per listing."""

    s = session_columns(UsSnapshot, closing)
    us = (
        select(
            Instrument.symbol,
            Instrument.name,
            COUNTRY.label("country"),
            SECTOR.label("sector"),
            Instrument.currency,
            s.date.label("date"),
            s.close.label("close_local"),
            s.change.label("change_percent"),
            s.volume.label("volume"),
            market_cap_eur(s.close).label("market_cap"),
        )
        .join(UsSnapshot, UsSnapshot.symbol == Instrument.symbol)
        .where(
            Instrument.is_us,
            # Latest session only, as in _tradable_snapshot (the world snapshot has no stale rows:
            # its job deletes the stocks it no longer lists).
            s.date == select(func.max(s.date)).scalar_subquery(),
            s.prev_close > 0,
            UsSnapshot.split.is_(False),
            s.close >= MIN_PRICE,
            s.volume >= MIN_VOLUME,
            Instrument.type.in_(("CS", "ADRC")),
            NOT_A_SECOND_LISTING,
        )
    )
    cap = WorldSnapshot.market_cap.cast(Float)
    world_cap = case((Instrument.currency == "EUR", cap), else_=cap / _LATEST_FX_RATE)
    w = session_columns(WorldSnapshot, closing)
    world = (
        select(
            Instrument.symbol,
            Instrument.name,
            COUNTRY.label("country"),
            SECTOR.label("sector"),
            Instrument.currency,
            w.date.label("date"),
            w.close.label("close_local"),
            w.change.label("change_percent"),
            func.coalesce(w.volume, 0).label("volume"),
            func.coalesce(world_cap, market_cap_eur(w.close)).label("market_cap"),
        )
        .join(WorldSnapshot, WorldSnapshot.symbol == Instrument.symbol)
        .where(~Instrument.is_us, w.prev_close > 0)
    )
    crypto_change = (CryptoSnapshot.close - CryptoSnapshot.prev_close) / CryptoSnapshot.prev_close * 100
    crypto_rows = (
        select(
            Instrument.symbol,
            Instrument.name,
            literal(crypto.MARKET, String).label("country"),
            null().cast(String).label("sector"),
            Instrument.currency,
            CryptoSnapshot.date,
            CryptoSnapshot.close.label("close_local"),
            crypto_change.label("change_percent"),
            func.coalesce(CryptoSnapshot.volume, 0).label("volume"),
            (CryptoSnapshot.market_cap.cast(Float) / _LATEST_FX_RATE).label("market_cap"),
        )
        .join(CryptoSnapshot, CryptoSnapshot.symbol == Instrument.symbol)
        .where(CryptoSnapshot.prev_close > 0)
    )
    return us.union_all(world, crypto_rows).subquery()


def heatmap_of(
    session: Session, *, country: str | None = None, sector: str | None = None, limit: int = 100, closing: bool = False
) -> tuple[dt.date | None, list[dict]]:
    """The `limit` largest stocks of one country (grouped by sector on the map) or of one sector
    across every country (grouped by country), sized by market cap in EUR.

    Returns the latest session date among the tiles and the tiles."""
    rows_q = _world_candidates(closing)
    query = select(rows_q).where(rows_q.c.market_cap.is_not(None), rows_q.c.market_cap > 0)
    if country:
        query = query.where(rows_q.c.country == country)
    if sector:
        query = query.where(rows_q.c.sector == sector)
    # Stablecoins and wrapped copies would be flat tiles or repeat Bitcoin and Ether: fetch a few
    # more rows to make up for them.
    extra = len(crypto.PEGGED) if country == crypto.MARKET else 0
    rows = session.execute(query.order_by(rows_q.c.market_cap.desc()).limit(limit + extra)).all()
    rows = [r for r in rows if not (r.country == crypto.MARKET and crypto.is_pegged(r.symbol))][:limit]

    converters = fx.converters(session, {r.currency for r in rows})
    tiles = [
        {
            "symbol": r.symbol,
            "name": r.name,
            "close": converters[r.currency].to_eur(float(r.close_local), r.date),
            "close_local": float(r.close_local),
            "currency": r.currency or "USD",
            "change_percent": float(r.change_percent),
            "volume": int(r.volume or 0),
            "dollar_volume": float(r.close_local) * int(r.volume or 0),
            "market_cap": float(r.market_cap),
            "sector": r.sector or None,
            "country": r.country,
        }
        for r in rows
    ]
    return max((r.date for r in rows), default=None), tiles


def snapshot_date(session: Session, closing: bool = False) -> dt.date | None:
    return session.scalar(select(func.max(session_columns(UsSnapshot, closing).date)))


def last_stored(session: Session, symbol: str) -> dt.date | None:
    return session.scalar(select(func.max(DailyPrice.date)).where(DailyPrice.symbol == symbol))


def transactions_today(session: Session, symbol: str) -> int | None:
    """Trades on the latest US session (Massive only; None for non-US or not-yet-synced)."""
    return session.scalar(select(UsSnapshot.transactions).where(UsSnapshot.symbol == symbol))
