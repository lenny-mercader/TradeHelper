"""The signed-in user's price alerts (pro mode). Every route requires a Clerk session."""

import datetime as dt
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select

from app.auth import CurrentUser
from app.models import Instrument, PriceAlert
from app.routers.deps import SessionDep, SettingsDep, load_instrument
from app.services import alerts
from app.services.profile import user_settings

router = APIRouter(prefix="/alerts", tags=["alerts"])


class AlertIn(BaseModel):
    symbol: str
    direction: Literal["above", "below"]
    price: Decimal = Field(gt=0)


class AlertOut(BaseModel):
    id: int
    symbol: str
    name: str | None
    currency: str | None
    direction: str
    price: float
    created_on: dt.date
    triggered_on: dt.date | None


def _out(a: PriceAlert, i: Instrument | None) -> AlertOut:
    return AlertOut(
        id=a.id,
        symbol=a.symbol,
        name=i.name if i else None,
        currency=i.currency if i else None,
        direction=a.direction,
        price=float(a.price),
        created_on=a.created_on,
        triggered_on=a.triggered_on,
    )


@router.get("")
def list_alerts(session: SessionDep, user_id: CurrentUser) -> list[AlertOut]:
    """Every alert, checked against the latest prices first: triggered ones first, newest first."""
    rows = session.execute(
        select(PriceAlert, Instrument)
        .join(Instrument, Instrument.symbol == PriceAlert.symbol)
        .where(PriceAlert.user_id == user_id)
    ).all()
    alerts.check(session, [a for a, _ in rows])
    session.commit()
    rows = sorted(rows, key=lambda r: (r[0].triggered_on is None, -r[0].id))
    return [_out(a, i) for a, i in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_alert(
    body: AlertIn, session: SessionDep, settings: SettingsDep, user_id: CurrentUser
) -> AlertOut:
    if not user_settings(session, user_id).pro_unlocked:
        raise HTTPException(status.HTTP_403_FORBIDDEN, {"code": "pro_required"})
    instrument = load_instrument(session, settings, body.symbol)
    user_settings(session, user_id, lock=True)  # two at once: counted one after the other
    count = session.scalar(select(func.count()).where(PriceAlert.user_id == user_id)) or 0
    if count >= alerts.MAX_ALERTS:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, {"code": "too_many_alerts", "params": {"max": alerts.MAX_ALERTS}}
        )
    alert = PriceAlert(
        user_id=user_id,
        symbol=instrument.symbol,
        direction=body.direction,
        price=body.price,
        created_on=dt.date.today(),
    )
    session.add(alert)
    session.commit()
    return _out(alert, instrument)


@router.delete("/{alert_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_alert(alert_id: int, session: SessionDep, user_id: CurrentUser) -> None:
    session.execute(
        delete(PriceAlert).where(PriceAlert.id == alert_id, PriceAlert.user_id == user_id)
    )
    session.commit()
