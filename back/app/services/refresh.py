"""Scheduled jobs (run by GitHub Actions through `python -m app.jobs`).

Nightly: US snapshot, every already-opened instrument the snapshot doesn't cover, then FX rates.
"""

import datetime as dt
from collections import Counter
from collections.abc import Callable

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import DailyPrice, Instrument, Order, PriceAlert, RealTrade, WatchlistItem
from app.providers.common import ProviderError, redact
from app.providers.massive import MassiveClient
from app.services import alerts, calendar, fx, instruments, market, trading
from app.services.catalog import refresh_catalog
from app.services.crypto import refresh_crypto
from app.services.etf import refresh_etfs
from app.services.world import refresh_world


def daily_refresh(session: Session, settings: Settings) -> dict[str, str]:
    results: dict[str, str] = {}

    def guard(name: str, fn: Callable[[], None], private: bool = False) -> None:
        """Run one step; record its failure without stopping the others.

        `private`: a step about the users' own stocks, orders or addresses. Only the kind of error is
        kept: its text may quote them, and GitHub shows this output to everybody."""
        try:
            fn()
        except Exception as exc:
            session.rollback()
            if private:
                results[name] = f"error: {type(exc).__name__}"
                return
            if isinstance(exc, ProviderError):
                results[name] = redact(f"error: {exc}", settings.massive_api_key)
                return
            # First line only: database errors embed the whole SQL statement.
            first_line = str(exc).splitlines()[0][:300] if str(exc) else ""
            results[name] = redact(
                f"error: {type(exc).__name__}: {first_line}", settings.massive_api_key
            )

    covered: set[str] = set()

    def snapshot() -> None:
        with MassiveClient(settings.massive_api_key) as massive:
            message, _, symbols = market.refresh_snapshot(session, massive)
        results["us_snapshot"] = message
        covered.update(symbols)

    guard("us_snapshot", snapshot)

    def world() -> None:
        # Stocks outside the US for the catalogue (prices of their last session).
        results["world"] = refresh_world(session)

    guard("world", world)

    def crypto() -> None:
        # The largest cryptocurrencies and their last complete UTC day (every day of the week).
        results["crypto"] = refresh_crypto(session)

    guard("crypto", crypto)

    def etf() -> None:
        # ETFs of the European and US exchanges, at their last close.
        results["etf"] = refresh_etfs(session)

    guard("etf", etf)

    today = dt.date.today()
    # Every instrument opened at least once, whether or not someone has it in a watchlist.
    opened = session.scalars(
        select(Instrument).where(Instrument.history_checked_on.is_not(None))
    ).all()
    # Counted, never named: GitHub shows this output to everybody, and these are the stocks the
    # users look at.
    failed: Counter[str] = Counter()
    for instrument in opened:
        symbol = instrument.symbol
        if symbol in covered:
            instrument.history_checked_on = today
            session.commit()
            continue
        # International, or US with missed nights: incremental load (Yahoo, then Massive).
        instrument.history_checked_on = None
        session.commit()
        try:
            instruments.ensure_loaded(session, settings, symbol, patient=True)
        except Exception as exc:
            session.rollback()
            failed[type(exc).__name__] += 1
    results["opened"] = (
        f"error: {failed.total()} of {len(opened)} stocks failed ({', '.join(failed)})"
        if failed
        else f"ok: {len(opened)} stocks"
    )

    def rates() -> None:
        results["fx"] = fx.refresh_all(session)

    guard("fx", rates)

    def events() -> None:
        # Pro mode's calendar (Yahoo refuses this call from the web server's host).
        results["calendar"] = calendar.refresh(session)

    guard("calendar", events, private=True)

    def orders() -> None:
        # Last: needs today's bars and exchange rates, both refreshed above.
        results["orders"] = trading.process_all(session)

    guard("orders", orders, private=True)

    def alert_emails() -> None:
        results["alerts"] = alerts.notify_all(session, settings)

    guard("alerts", alert_emails, private=True)

    def unused() -> None:
        results["unused"] = forget_unused(session)

    guard("unused", unused, private=True)
    return results


# Histories kept although nobody follows, trades or holds these stocks: the last ones opened.
KEPT_UNUSED = 700


def forget_unused(session: Session) -> str:
    """Clear the prices of stocks opened long ago that no user has anything to do with.

    Each history takes about 160 kB of a 500 MB database. Their page still works: opening it loads
    them again."""
    used = (
        select(WatchlistItem.symbol)
        .union(select(Order.symbol), select(RealTrade.symbol), select(PriceAlert.symbol))
        .subquery()
    )
    old = list(
        session.scalars(
            select(Instrument.symbol)
            .where(Instrument.history_loaded_at.is_not(None), Instrument.symbol.not_in(select(used.c.symbol)))
            .order_by(Instrument.history_loaded_at.desc())
            .offset(KEPT_UNUSED)
        )
    )
    if old:
        session.execute(delete(DailyPrice).where(DailyPrice.symbol.in_(old)))
        session.execute(
            update(Instrument)
            .where(Instrument.symbol.in_(old))
            .values(history_loaded_at=None, history_checked_on=None)
        )
        session.commit()
    return f"ok: {len(old)} histories cleared"


def world_refresh(session: Session, _settings: Settings) -> dict[str, str]:
    try:
        return {"world": refresh_world(session)}
    except ProviderError as exc:
        session.rollback()
        return {"world": f"error: {exc}"}


def crypto_refresh(session: Session, _settings: Settings) -> dict[str, str]:
    try:
        return {"crypto": refresh_crypto(session)}
    except ProviderError as exc:
        session.rollback()
        return {"crypto": f"error: {exc}"}


def etf_refresh(session: Session, _settings: Settings) -> dict[str, str]:
    try:
        return {"etf": refresh_etfs(session)}
    except ProviderError as exc:
        session.rollback()
        return {"etf": f"error: {exc}"}


def catalog_refresh(session: Session, settings: Settings) -> dict[str, str]:
    try:
        with MassiveClient(settings.massive_api_key) as massive:
            return {"catalog": refresh_catalog(session, massive)}
    except ProviderError as exc:
        session.rollback()
        return {"catalog": redact(f"error: {exc}", settings.massive_api_key)}
