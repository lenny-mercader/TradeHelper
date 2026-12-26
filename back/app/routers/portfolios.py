"""The signed-in user's paper-trading portfolios: list, create, rename, delete.

What is in one of them (value, orders...) is in routers/portfolio.py, with `?portfolio=<id>`."""

import datetime as dt
from decimal import Decimal

from fastapi import APIRouter, status
from pydantic import BaseModel, Field, field_validator

from app.auth import CurrentUser
from app.models import Portfolio
from app.routers.deps import SessionDep
from app.routers.portfolio import order_error
from app.services import trading

router = APIRouter(prefix="/portfolios", tags=["portfolio"])


class NameIn(BaseModel):
    name: str = Field(max_length=60)

    @field_validator("name")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not (value := value.strip()):
            raise ValueError("Enter a name")
        return value


class PortfolioIn(NameIn):
    initial_cash: Decimal  # EUR; limits in services/trading.py, whose error the site words


class PortfolioItem(BaseModel):
    id: int
    name: str | None  # null: the first one, never renamed
    initial_cash: float
    started_on: dt.date


def _item(p: Portfolio) -> PortfolioItem:
    return PortfolioItem(id=p.id, name=p.name, initial_cash=float(p.initial_cash), started_on=p.started_on)


@router.get("")
def list_portfolios(session: SessionDep, user_id: CurrentUser) -> list[PortfolioItem]:
    """Oldest first. A new user gets their first one here."""
    items = [_item(p) for p in trading.portfolios(session, user_id)]
    session.commit()
    return items


@router.post("", status_code=status.HTTP_201_CREATED)
def create_portfolio(body: PortfolioIn, session: SessionDep, user_id: CurrentUser) -> PortfolioItem:
    try:
        return _item(trading.create_portfolio(session, user_id, body.name, body.initial_cash))
    except trading.OrderError as exc:
        session.rollback()
        raise order_error(exc) from None


@router.patch("/{portfolio_id}")
def rename_portfolio(portfolio_id: int, body: NameIn, session: SessionDep, user_id: CurrentUser) -> PortfolioItem:
    try:
        portfolio = trading.get_portfolio(session, user_id, portfolio_id, lock=True)
    except trading.OrderError as exc:
        raise order_error(exc) from None
    portfolio.name = body.name
    session.commit()
    return _item(portfolio)


@router.delete("/{portfolio_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_portfolio(portfolio_id: int, session: SessionDep, user_id: CurrentUser) -> None:
    try:
        trading.delete_portfolio(session, user_id, portfolio_id)
    except trading.OrderError as exc:
        session.rollback()
        raise order_error(exc) from None
