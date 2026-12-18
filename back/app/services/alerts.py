"""Price alerts (pro mode): checked whenever the user lists them, against the daily highs and
lows stored since the alert was set and today's delayed price. No e-mail: the site shows them."""

import datetime as dt
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import DailyPrice, Instrument, PriceAlert
from app.services import live

MAX_ALERTS = 50
DIRECTIONS = ("above", "below")


def reached(direction: str, level: Decimal, high: float | None, low: float | None) -> bool:
    if direction == "above":
        return high is not None and high >= level
    return low is not None and low <= level


def check(session: Session, alerts: list[PriceAlert]) -> None:
    """Mark the pending alerts whose level was reached (commits nothing)."""
    pending = [a for a in alerts if a.triggered_on is None]
    if not pending:
        return
    instruments = {
        i.symbol: i
        for i in session.scalars(select(Instrument).where(Instrument.symbol.in_({a.symbol for a in pending})))
    }
    quotes = live.quotes(session, list(instruments.values()))
    for alert in pending:
        bars = select(func.max(DailyPrice.high), func.min(DailyPrice.low)).where(DailyPrice.symbol == alert.symbol, DailyPrice.date >= alert.created_on)
        high, low = session.execute(bars).one()
        # Days with a stored bar: the first one that reached the level.
        if reached(alert.direction, alert.price, high and float(high), low and float(low)):
            level = float(alert.price)
            cond = DailyPrice.high >= level if alert.direction == "above" else DailyPrice.low <= level
            alert.triggered_on = session.scalar(
                select(func.min(DailyPrice.date)).where(
                    DailyPrice.symbol == alert.symbol, DailyPrice.date >= alert.created_on, cond
                )
            )
            continue
        q = quotes.get(alert.symbol)
        if q and reached(alert.direction, alert.price, q.price_local, q.price_local):
            alert.triggered_on = q.session_date
