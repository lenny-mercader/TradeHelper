"""Scheduled jobs (run by GitHub Actions through `python -m app.jobs`).

Nightly: US snapshot, every already-opened instrument the snapshot doesn't cover, then FX rates.
"""

import datetime as dt
from collections.abc import Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import Instrument
from app.providers.common import ProviderError, redact
from app.providers.massive import MassiveClient
from app.services import alerts, calendar, fx, instruments, market, trading
from app.services.catalog import refresh_catalog
from app.services.crypto import refresh_crypto
from app.services.etf import refresh_etfs
from app.services.world import refresh_world


def daily_refresh(session: Session, settings: Settings) -> dict[str, str]:
    results: dict[str, str] = {}

    def guard(name: str, fn: Callable[[], None]) -> None:
        """Run one step; record its failure without stopping the others."""
        try:
            fn()
        except ProviderError as exc:
            session.rollback()
            results[name] = redact(f"error: {exc}", settings.massive_api_key)
        except Exception as exc:
            session.rollback()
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
    for instrument in opened:
        symbol = instrument.symbol
        if symbol in covered:
            instrument.history_checked_on = today
            session.commit()
            continue
        # International, or US with missed nights: incremental load (Yahoo, then Massive).
        instrument.history_checked_on = None
        session.commit()

        def load(symbol: str = symbol) -> None:
            instruments.ensure_loaded(session, settings, symbol)
            results[symbol] = f"ok: up to {market.last_stored(session, symbol)}"

        guard(symbol, load)

    def rates() -> None:
        results["fx"] = fx.refresh_all(session)

    guard("fx", rates)

    def events() -> None:
        # Pro mode's calendar (Yahoo refuses this call from the web server's host).
        results["calendar"] = calendar.refresh(session)

    guard("calendar", events)

    def orders() -> None:
        # Last: needs today's bars and exchange rates, both refreshed above.
        results["orders"] = trading.process_all(session)

    guard("orders", orders)

    def alert_emails() -> None:
        results["alerts"] = alerts.notify_all(session, settings)

    guard("alerts", alert_emails)
    return results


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
