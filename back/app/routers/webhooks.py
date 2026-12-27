"""Clerk webhooks (signed with Svix). Public route: authenticity comes from the signature."""

import json
import logging

from fastapi import APIRouter, HTTPException, Request, Response, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import delete, update
from sqlalchemy.orm import Session
from svix.webhooks import Webhook, WebhookVerificationError

from app.auth import forget
from app.models import Account, NewsPreference, PriceAlert, UserSettings, WatchlistItem
from app.routers.deps import SessionDep, SettingsDep

router = APIRouter(prefix="/webhooks", tags=["webhooks"])
log = logging.getLogger(__name__)

SVIX_HEADERS = ("svix-id", "svix-timestamp", "svix-signature")


def _erase(session: Session, user_id: str) -> None:
    """Account deleted (by the user or an admin): erase their data (GDPR)."""
    forget(user_id)  # first: a page still open must not write anything back
    result = session.execute(delete(WatchlistItem).where(WatchlistItem.user_id == user_id))
    # Portfolios and their orders, real accounts and their trades go with them (ON DELETE CASCADE).
    for model in (UserSettings, Account, PriceAlert, NewsPreference):
        session.execute(delete(model).where(model.user_id == user_id))
    session.commit()
    log.info("Deleted %s watchlist items of a deleted Clerk user", result.rowcount)


def _follow_address(session: Session, user_id: str, data: dict) -> None:
    """The account's address changed: the alerts of someone who had them e-mailed no longer go to the
    old one, which may not be theirs any more. Off if the new one is not confirmed."""
    primary = data.get("primary_email_address_id")
    found = next((a for a in data.get("email_addresses") or [] if a.get("id") == primary), None) or {}
    confirmed = (found.get("verification") or {}).get("status") == "verified"
    session.execute(
        update(UserSettings)
        .where(UserSettings.user_id == user_id, UserSettings.alert_email.is_not(None))
        .values(alert_email=found.get("email_address") if confirmed else None)
    )
    session.commit()


@router.post("/clerk", status_code=status.HTTP_204_NO_CONTENT)
async def clerk_webhook(request: Request, session: SessionDep, settings: SettingsDep) -> Response:
    if not settings.clerk_webhook_signing_secret:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Webhook not configured")

    body = await request.body()
    headers = {h: request.headers.get(h, "") for h in SVIX_HEADERS}
    try:
        # svix >= 2.9 only verifies (returns None); the body is parsed once it is trusted.
        Webhook(settings.clerk_webhook_signing_secret).verify(body, headers)
    except WebhookVerificationError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid signature") from None
    event = json.loads(body)

    data = event.get("data") or {}
    # In threads: the others are answered meanwhile.
    if event.get("type") == "user.deleted" and data.get("id"):
        await run_in_threadpool(_erase, session, data["id"])
    elif event.get("type") == "user.updated" and data.get("id"):
        await run_in_threadpool(_follow_address, session, data["id"], data)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
