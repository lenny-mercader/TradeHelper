"""The intraday job: live prices for the catalogue, the heatmap and the watchlist during sessions.

Every 20 minutes on weekdays (.github/workflows/intraday-refresh.yml): the US stocks above
US_MIN_CAP get their session so far from Yahoo's screener (delayed ~15 minutes) as `live` rows of
`us_snapshot`, which Massive's final bars replace at night; stocks outside the US and
cryptocurrencies are refreshed by their own jobs, which already store live screener prices.
"""

import datetime as dt
from decimal import Decimal
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import UsSnapshot
from app.providers import yahoo
from app.services import alerts
from app.services.crypto import refresh_crypto
from app.services.world import refresh_world

US_EXCHANGES = ("NMS", "NYQ")  # Nasdaq, New York Stock Exchange
US_MIN_CAP = 2e9  # USD: ~1,500 stocks, 6 screener calls
NEW_YORK = ZoneInfo("America/New_York")


def _row(q: dict[str, Any]) -> dict[str, Any] | None:
    """A live us_snapshot row from a screener quote (symbols as Massive writes them: BRK.B), with
    whether its session is over."""
    fields = ("regularMarketPrice", "regularMarketOpen", "regularMarketDayHigh", "regularMarketDayLow")
    when = q.get("regularMarketTime")
    if not q.get("symbol") or not isinstance(when, (int, float)) or any(not q.get(f) for f in fields):
        return None
    d = lambda key: Decimal(str(q[key]))  # noqa: E731
    prev = q.get("regularMarketPreviousClose")
    return {
        "symbol": q["symbol"].replace("-", "."),
        "date": dt.datetime.fromtimestamp(when, NEW_YORK).date(),
        "open": d("regularMarketOpen"),
        "high": d("regularMarketDayHigh"),
        "low": d("regularMarketDayLow"),
        "close": d("regularMarketPrice"),
        "volume": int(q.get("regularMarketVolume") or 0),
        "prev_close": Decimal(str(prev)) if prev else None,
        "over": yahoo.session_over(q),
    }


def refresh_us_live(session: Session) -> str:
    rows: list[dict[str, Any]] = []
    for exchange in US_EXCHANGES:
        rows += [r for q in yahoo.screen_exchange(exchange, US_MIN_CAP) if (r := _row(q))]
    stored = {s: (d, live) for s, d, live in session.execute(select(UsSnapshot.symbol, UsSnapshot.date, UsSnapshot.live))}
    # Only tickers the catalogue has: a new session, or the live one moving on. A final (Massive)
    # bar is never replaced, so the night job still sees which session it last stored.
    changes = [
        r
        for r in rows
        if r["symbol"] in stored
        and (r["date"] > stored[r["symbol"]][0] or (r["date"] == stored[r["symbol"]][0] and stored[r["symbol"]][1]))
    ]
    if changes:
        columns = ("symbol", "date", "open", "high", "low", "close", "volume", "prev_close")
        session.execute(
            update(UsSnapshot),
            [{k: r[k] for k in columns} | {"transactions": None, "split": False, "live": True} for r in changes],
        )
    # The last finished session stays there while the next one trades.
    settled = [
        {"symbol": r["symbol"]} | {f"settled_{k}": r[k] for k in ("date", "close", "prev_close", "volume")}
        for r in changes
        if r["over"]
    ]
    if settled:
        session.execute(update(UsSnapshot), settled)
    session.commit()
    day = max((r["date"] for r in changes), default=None)
    return f"ok: {len(changes)}/{len(rows)} US stocks live" + (f" ({day})" if day else "")


def intraday_refresh(session: Session, settings: Settings) -> dict[str, str]:
    results: dict[str, str] = {}
    steps = (
        ("us_live", refresh_us_live),
        ("world", refresh_world),
        ("crypto", refresh_crypto),
        # Last: e-mails the price alerts the session reached so far.
        ("alerts", lambda s: alerts.notify_all(s, settings)),
    )
    for name, step in steps:
        try:
            results[name] = step(session)
        except Exception as exc:  # one failing source must not stop the others
            session.rollback()
            results[name] = f"error: {type(exc).__name__}: {str(exc).splitlines()[0][:200] if str(exc) else ''}"
    return results
