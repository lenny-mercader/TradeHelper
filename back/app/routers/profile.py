"""The signed-in user's profile: pro mode access, e-mails of triggered price alerts."""

from clerk_backend_api import Clerk
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel

from app.auth import CurrentUser
from app.routers.deps import SessionDep, SettingsDep
from app.services.profile import quiz_passed, user_settings

router = APIRouter(prefix="/profile", tags=["profile"])


class ProfileOut(BaseModel):
    pro_unlocked: bool
    # Where triggered price alerts are e-mailed (null: off).
    alert_email: str | None = None


class AlertEmailIn(BaseModel):
    enabled: bool


class ProQuizIn(BaseModel):
    answers: dict[str, str]


@router.get("")
def get_profile(session: SessionDep, user_id: CurrentUser) -> ProfileOut:
    account = user_settings(session, user_id)
    session.commit()  # the account row may have just been created
    return ProfileOut(pro_unlocked=account.pro_unlocked, alert_email=account.alert_email)


@router.post("/pro")
def unlock_pro(body: ProQuizIn, session: SessionDep, user_id: CurrentUser) -> ProfileOut:
    """Unlock pro mode if every quiz answer is right (400 otherwise, nothing stored)."""
    if not quiz_passed(body.answers):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, {"code": "quiz_failed"})
    account = user_settings(session, user_id, lock=True)
    account.pro_unlocked = True
    session.commit()
    return ProfileOut(pro_unlocked=True, alert_email=account.alert_email)


def _primary_email(secret_key: str, user_id: str) -> str | None:
    """The account's primary address, from Clerk (never from the browser: no e-mailing others)."""
    user = Clerk(bearer_auth=secret_key, timeout_ms=8000).users.get(user_id=user_id)
    for address in user.email_addresses or []:
        if address.id == user.primary_email_address_id:
            # Never an address whose owner did not confirm it: it could be anybody's.
            confirmed = getattr(address.verification, "status", "verified") == "verified"
            return address.email_address if confirmed else None
    return None


@router.put("/alert-email")
def set_alert_email(
    body: AlertEmailIn, session: SessionDep, settings: SettingsDep, user_id: CurrentUser
) -> ProfileOut:
    """Turn the e-mails of triggered price alerts on (to the account's primary address) or off."""
    if not user_settings(session, user_id).pro_unlocked:
        raise HTTPException(status.HTTP_403_FORBIDDEN, {"code": "pro_required", "params": {}})
    session.commit()  # gives the database connection back while we wait for Clerk
    email = None
    if body.enabled:
        try:
            email = _primary_email(settings.clerk_secret_key or "", user_id)
        except Exception:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Clerk unavailable, try again") from None
        if not email:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, {"code": "no_email", "params": {}})
    account = user_settings(session, user_id, lock=True)
    account.alert_email = email
    session.commit()
    return ProfileOut(pro_unlocked=True, alert_email=email)
