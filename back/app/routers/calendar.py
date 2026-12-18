"""Pro mode's calendar of upcoming earnings and dividends. Requires a Clerk session."""

import datetime as dt
from dataclasses import asdict

from fastapi import APIRouter
from pydantic import BaseModel

from app.auth import CurrentUser
from app.routers.deps import SessionDep
from app.services import calendar

router = APIRouter(prefix="/calendar", tags=["calendar"])


class EventOut(BaseModel):
    date: dt.date
    kind: str
    symbol: str
    name: str | None
    mine: bool
    eps_estimate: float | None
    currency: str | None = None  # of the EPS estimate: the stock's


@router.get("")
def get_calendar(session: SessionDep, user_id: CurrentUser) -> list[EventOut]:
    """Next 90 days: earnings (with the analysts' EPS estimate), ex-dividend and payment dates,
    for the user's stocks (held, ordered, watched) and the 20 largest companies."""
    return [EventOut(**asdict(e)) for e in calendar.events(session, user_id)]
