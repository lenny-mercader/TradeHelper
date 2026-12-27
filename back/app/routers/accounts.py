"""The signed-in user's real accounts (PEA, CTO, crypto) and the trades they record in them.

TradeHelper places no order: the user trades at their broker and records it here.
"""

import datetime as dt
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select

from app import limits
from app.auth import CurrentUser
from app.models import Account, Instrument, RealTrade
from app.routers.deps import OWN_TURN, ClosingDep, SessionDep, SettingsDep, load_instrument
from app.schemas import PositionOut
from app.services import real, real_history, risk
from app.services.profile import user_settings

router = APIRouter(prefix="/accounts", tags=["accounts"])


class AccountIn(BaseModel):
    kind: Literal["pea", "cto", "crypto"]
    name: str = Field(min_length=1, max_length=60)


class AccountOut(BaseModel):
    id: int
    kind: str
    name: str
    trades: int


class TradeIn(BaseModel):
    symbol: str
    kind: Literal["buy", "sell", "dividend", "bonus"]
    date: dt.date
    quantity: Decimal = Field(default=Decimal(0), ge=0)
    price: Decimal | None = Field(default=None, gt=0)  # per share, in the stock's currency
    amount: Decimal | None = Field(default=None, gt=0)  # EUR, for dividends and bonuses
    fee: Decimal = Field(default=Decimal(0), ge=0)
    tax: Decimal = Field(default=Decimal(0), ge=0)
    note: str | None = Field(default=None, max_length=280)
    stop: Decimal | None = Field(default=None, gt=0)  # the plan of a buy, in the stock's currency
    target: Decimal | None = Field(default=None, gt=0)


class TradeOut(BaseModel):
    id: int
    account_id: int
    symbol: str
    name: str | None
    kind: str
    traded_at: dt.datetime
    quantity: float
    price: float | None
    price_currency: str | None
    amount: float
    fee: float
    tax: float
    note: str | None
    source: str
    stop: float | None = None
    target: float | None = None


class PlanOut(BaseModel):
    stop: float | None
    target: float | None
    currency: str | None
    note: str | None
    date: dt.date


class JournalOut(BaseModel):
    trades: int
    wins: int
    win_rate: float | None
    average_gain: float | None
    average_loss: float | None
    payoff: float | None
    worst: float | None
    stops: int
    stops_kept: int


class ClosedOut(BaseModel):
    symbol: str
    day: dt.date
    gain: float
    percent: float | None
    stop_kept: bool | None


class SummaryOut(BaseModel):
    positions: list[PositionOut]
    value: float
    cost: float
    unrealized: float
    realized: float
    dividends: float
    fees: float
    taxes: float
    plans: dict[str, PlanOut]
    journal: JournalOut
    closed: list[ClosedOut]  # the 20 latest sales


def _error(e: real.TradeError) -> HTTPException:
    code = status.HTTP_404_NOT_FOUND if e.code == "no_account" else status.HTTP_422_UNPROCESSABLE_CONTENT
    return HTTPException(code, detail=e.detail())


def _account(session, user_id: str, account_id: int) -> Account:
    try:
        return real.get_account(session, user_id, account_id)
    except real.TradeError as e:
        raise _error(e) from e


@router.get("", response_model=list[AccountOut])
def list_accounts(session: SessionDep, user_id: CurrentUser) -> list[AccountOut]:
    counts = dict(
        session.execute(
            select(RealTrade.account_id, func.count()).where(RealTrade.user_id == user_id).group_by(RealTrade.account_id)
        ).all()
    )
    return [
        AccountOut(id=a.id, kind=a.kind, name=a.name, trades=counts.get(a.id, 0))
        for a in real.accounts(session, user_id)
    ]


@router.post("", response_model=AccountOut, status_code=status.HTTP_201_CREATED)
def create_account(body: AccountIn, session: SessionDep, user_id: CurrentUser) -> AccountOut:
    user_settings(session, user_id, lock=True)  # two at once: counted one after the other
    if len(real.accounts(session, user_id)) >= real.MAX_ACCOUNTS:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "too_many_accounts", "params": {"max": real.MAX_ACCOUNTS}, "message": "Too many accounts"},
        )
    account = Account(user_id=user_id, kind=body.kind, name=body.name.strip())
    session.add(account)
    session.commit()
    return AccountOut(id=account.id, kind=account.kind, name=account.name, trades=0)


@router.patch("/{account_id}", response_model=AccountOut)
def rename_account(account_id: int, body: AccountIn, session: SessionDep, user_id: CurrentUser) -> AccountOut:
    account = _account(session, user_id, account_id)
    account.name, account.kind = body.name.strip(), body.kind
    session.commit()
    n = session.scalar(select(func.count()).where(RealTrade.account_id == account.id)) or 0
    return AccountOut(id=account.id, kind=account.kind, name=account.name, trades=n)


@router.delete("/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(account_id: int, session: SessionDep, user_id: CurrentUser) -> None:
    account = _account(session, user_id, account_id)
    session.execute(delete(RealTrade).where(RealTrade.account_id == account.id))
    session.delete(account)
    session.commit()


@router.get("/summary", response_model=SummaryOut, dependencies=[OWN_TURN])
def summary(
    session: SessionDep, user_id: CurrentUser, closing: ClosingDep, account: int | None = None
) -> SummaryOut:
    """One account (`?account=id`), or all the real accounts together."""
    if account is not None:
        _account(session, user_id, account)
    s = real.summary(session, user_id, account, closing)
    return SummaryOut(
        positions=[PositionOut(**vars(p)) for p in s.positions],
        value=s.value,
        cost=s.cost,
        unrealized=s.unrealized,
        realized=s.realized,
        dividends=s.dividends,
        fees=s.fees,
        taxes=s.taxes,
        plans={k: PlanOut(**v) for k, v in s.plans.items()},
        journal=JournalOut(**s.journal),
        closed=[
            ClosedOut(symbol=c.symbol, day=c.day, gain=c.gain, percent=c.percent, stop_kept=c.stop_kept)
            for c in s.closed
        ],
    )


class TaxYearOut(BaseModel):
    year: int
    kind: str
    gains: float
    losses: float
    net: float
    sales: int
    dividends: float
    withheld: float


@router.get("/tax", response_model=list[TaxYearOut], dependencies=[OWN_TURN])
def tax(session: SessionDep, user_id: CurrentUser) -> list[TaxYearOut]:
    """Realized gains and dividends by year and account kind, for the tax return."""
    return [TaxYearOut(**vars(r), net=r.net) for r in real.tax_summary(session, user_id)]


class ValueHistoryOut(BaseModel):
    dates: list[dt.date]
    values: list[float]
    benchmark: list[float | None]
    benchmark_key: str


@router.get("/history", response_model=ValueHistoryOut, dependencies=[OWN_TURN])
def get_history(
    session: SessionDep,
    settings: SettingsDep,
    user_id: CurrentUser,
    closing: ClosingDep,
    account: int | None = None,
    benchmark: Literal["sp500", "nasdaq", "msci_world", "cac40", "msci_emu"] = "sp500",
) -> ValueHistoryOut:
    """Daily value of the positions since the first trade, next to the same money in an index."""
    if account is not None:
        _account(session, user_id, account)
    h = real_history.history(session, settings, user_id, account, benchmark, closing)
    return ValueHistoryOut(dates=h.dates, values=h.values, benchmark=h.benchmark, benchmark_key=h.benchmark_key)


class PairOut(BaseModel):
    a: str
    b: str
    correlation: float


class RiskOut(BaseModel):
    sessions: int
    volatility: float | None
    annual_return: float | None
    sharpe: float | None
    beta: float | None
    max_drawdown: float | None
    pairs: list[PairOut]
    currencies: dict[str, float]
    market: dict[str, float | None]  # the benchmark over the same sessions
    benchmark: str  # which one


@router.get("/risk", response_model=RiskOut, dependencies=[OWN_TURN])
def get_risk(
    session: SessionDep,
    settings: SettingsDep,
    user_id: CurrentUser,
    account: int | None = None,
    benchmark: Literal["sp500", "nasdaq", "msci_world", "cac40", "msci_emu"] = "sp500",
) -> RiskOut:
    """Volatility, beta, Sharpe, drawdown, correlations and currencies of the current positions."""
    if account is not None:
        _account(session, user_id, account)
    r = risk.measures(session, settings, user_id, account, benchmark)
    return RiskOut(
        sessions=r.sessions,
        volatility=r.volatility,
        annual_return=r.annual_return,
        sharpe=r.sharpe,
        beta=r.beta,
        max_drawdown=r.max_drawdown,
        pairs=[PairOut(**vars(p)) for p in r.pairs],
        currencies=r.currencies,
        market=r.market,
        benchmark=benchmark,
    )


def _trades_out(session, rows: list[RealTrade]) -> list[TradeOut]:
    names = dict(
        session.execute(
            select(Instrument.symbol, Instrument.name).where(Instrument.symbol.in_({t.symbol for t in rows}))
        ).all()
    )
    return [
        TradeOut(
            id=t.id,
            account_id=t.account_id,
            symbol=t.symbol,
            name=names.get(t.symbol),
            kind=t.kind,
            traded_at=t.traded_at,
            quantity=float(t.quantity),
            price=float(t.price) if t.price is not None else None,
            price_currency=t.price_currency,
            amount=float(t.amount),
            fee=float(t.fee),
            tax=float(t.tax),
            note=t.note,
            source=t.source,
            stop=float(t.stop) if t.stop is not None else None,
            target=float(t.target) if t.target is not None else None,
        )
        for t in rows
    ]


@router.get("/trades", response_model=list[TradeOut], dependencies=[OWN_TURN])
def list_trades(session: SessionDep, user_id: CurrentUser, account: int | None = None) -> list[TradeOut]:
    if account is not None:
        _account(session, user_id, account)
    return _trades_out(session, real.trades(session, user_id, account))


@router.post("/{account_id}/trades", response_model=TradeOut, status_code=status.HTTP_201_CREATED)
def add_trade(
    account_id: int, body: TradeIn, session: SessionDep, settings: SettingsDep, user_id: CurrentUser
) -> TradeOut:
    account = _account(session, user_id, account_id)
    instrument = load_instrument(session, settings, body.symbol.strip().upper())
    user_settings(session, user_id, lock=True)  # the same sale sent twice: the second finds no share left
    try:
        trade = real.add_trade(
            session,
            user_id,
            account,
            instrument,
            body.kind,
            body.date,
            body.quantity,
            body.price,
            body.amount,
            body.fee,
            body.tax,
            body.note,
            body.stop,
            body.target,
        )
    except real.TradeError as e:
        raise _error(e) from e
    session.commit()
    return _trades_out(session, [trade])[0]


@router.delete("/trades/{trade_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trade(trade_id: int, session: SessionDep, user_id: CurrentUser) -> None:
    trade = session.get(RealTrade, trade_id)
    if trade is None or trade.user_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Unknown trade")
    session.delete(trade)
    session.commit()


class ImportIn(BaseModel):
    content: str = Field(max_length=5_000_000)


class ImportOut(BaseModel):
    imported: int
    duplicates: int
    ignored: int
    unresolved: list[str]


# An import may look up 200 securities, for minutes: one at a time per user, two for the whole server.
MAX_IMPORTS = 2
_importing: set[str] = set()
_import_lock = threading.Lock()


def _wait(seconds: int) -> HTTPException:
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        {"code": "too_many_requests", "params": {}, "message": "Too many requests: wait a minute"},
        headers={"Retry-After": str(seconds)},
    )


@contextmanager
def _one_import(user_id: str) -> Iterator[None]:
    with _import_lock:
        if user_id in _importing or len(_importing) >= MAX_IMPORTS:
            raise _wait(60)
        _importing.add(user_id)
    try:
        yield
    finally:
        with _import_lock:
            _importing.discard(user_id)


@router.post("/{account_id}/import/traderepublic", response_model=ImportOut)
def import_trade_republic(
    account_id: int, body: ImportIn, session: SessionDep, settings: SettingsDep, user_id: CurrentUser
) -> ImportOut:
    """The CSV of Trade Republic's transaction export; importing the same file twice adds nothing."""
    from app.services.tr_import import ImportError_

    account = _account(session, user_id, account_id)
    if seconds := limits.imports.wait(user_id):
        raise _wait(seconds)
    try:
        with _one_import(user_id):
            result = real.import_trade_republic(session, settings, user_id, account, body.content)
    except ImportError_ as e:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail={"code": e.code, "params": {}, "message": str(e)}
        ) from e
    except real.TradeError as e:
        raise _error(e) from e
    session.commit()
    return ImportOut(**vars(result))
