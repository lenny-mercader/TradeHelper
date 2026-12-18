"""The signed-in user's profile: pro mode access."""

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel

from app.auth import CurrentUser
from app.routers.deps import SessionDep
from app.services import trading
from app.services.profile import quiz_passed

router = APIRouter(prefix="/profile", tags=["profile"])


class ProfileOut(BaseModel):
    pro_unlocked: bool


class ProQuizIn(BaseModel):
    answers: dict[str, str]


@router.get("")
def get_profile(session: SessionDep, user_id: CurrentUser) -> ProfileOut:
    portfolio = trading.get_portfolio(session, user_id)
    session.commit()  # the account row may have just been created
    return ProfileOut(pro_unlocked=portfolio.pro_unlocked)


@router.post("/pro")
def unlock_pro(body: ProQuizIn, session: SessionDep, user_id: CurrentUser) -> ProfileOut:
    """Unlock pro mode if every quiz answer is right (400 otherwise, nothing stored)."""
    if not quiz_passed(body.answers):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, {"code": "quiz_failed"})
    portfolio = trading.get_portfolio(session, user_id, lock=True)
    portfolio.pro_unlocked = True
    session.commit()
    return ProfileOut(pro_unlocked=True)
