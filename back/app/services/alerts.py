"""Price alerts (pro mode): checked whenever the user lists them, against the daily highs and
lows stored since the alert was set and today's delayed price, and by the jobs, which e-mail the
users who opted in (notify_all)."""

import datetime as dt
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import DailyPrice, Instrument, PriceAlert, UserSettings
from app.providers import mailer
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


# An alert reached longer ago than this when e-mails were turned on is not e-mailed (stale news).
NOTIFY_WITHIN = dt.timedelta(days=3)


def _message(alert: PriceAlert, name: str | None, currency: str | None, site_url: str) -> tuple[str, str]:
    way = "au-dessus de" if alert.direction == "above" else "en dessous de"
    level = f"{alert.price.normalize():f} {currency or ''}".strip()
    subject = f"Alerte {alert.symbol} : cours {way} {level}"
    text = (
        f"{name or alert.symbol} ({alert.symbol}) est passé {way} {level} "
        f"le {alert.triggered_on:%d/%m/%Y}.\n\n"
        f"Voir l'action : {site_url}/stock/{alert.symbol}\n"
        f"Gérer vos alertes : {site_url}/profile?tab=alerts\n\n"
        "Cours différés, à titre informatif : ceci n'est pas un conseil en investissement.\n"
        "Pour ne plus recevoir ces e-mails, désactivez-les dans Profil et réglages > Mes alertes."
    )
    return subject, text


def notify_all(session: Session, settings: Settings) -> str:
    """Job step: check the alerts of the users who turned e-mails on, and e-mail the new ones."""
    if not settings.brevo_api_key or not settings.alert_sender_email:
        return "skipped: no e-mail key (BREVO_API_KEY, ALERT_SENDER_EMAIL)"
    emails = dict(
        session.execute(select(UserSettings.user_id, UserSettings.alert_email).where(UserSettings.alert_email.is_not(None))).all()
    )
    if not emails:
        return "ok: no user with e-mails on"
    alerts = list(
        session.scalars(
            select(PriceAlert).where(PriceAlert.user_id.in_(emails), PriceAlert.notified_at.is_(None))
        )
    )
    check(session, alerts)
    names = {
        s: (n, c)
        for s, n, c in session.execute(
            select(Instrument.symbol, Instrument.name, Instrument.currency).where(
                Instrument.symbol.in_({a.symbol for a in alerts})
            )
        )
    }
    now = dt.datetime.now(dt.UTC)
    sent = failed = 0
    for alert in alerts:
        if alert.triggered_on is None:
            continue
        if alert.triggered_on >= now.date() - NOTIFY_WITHIN:
            name, currency = names.get(alert.symbol, (None, None))
            subject, text = _message(alert, name, currency, settings.site_url)
            try:
                mailer.send(settings.brevo_api_key, settings.alert_sender_email, emails[alert.user_id], subject, text)
            except Exception:  # retried on the next run; the others still go out
                failed += 1
                continue
            sent += 1
        alert.notified_at = now
        session.commit()
    session.commit()
    status = "error" if failed and not sent else "ok"
    return f"{status}: {sent} alert e-mails sent" + (f", {failed} failed" if failed else "")
