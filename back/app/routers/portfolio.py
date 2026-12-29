"""Paper trading (fictitious money). Every route requires a Clerk session."""

from dataclasses import asdict

from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import Select, func, select

from app.auth import CurrentUser
from app.models import Instrument, Order, Portfolio
from app.routers.deps import OWN_TURN, ClosingDep, SessionDep, SettingsDep, load_instrument
from app.schemas import (
    AllocationSlice,
    OrderIn,
    OrderOut,
    PortfolioHistory,
    JournalOut,
    PortfolioOut,
    PositionOut,
)
from app.services import portfolio as portfolio_service
from app.services import trading

router = APIRouter(prefix="/portfolio", tags=["portfolio"])

ORDER_HISTORY_LIMIT = 200  # of each status: the site filters them (ORDERS_KEPT in front/src/api.ts)

# Which of the user's portfolios (routers/portfolios.py lists them): their first one by default.
PortfolioId = Annotated[int | None, Query(alias="portfolio")]


def order_error(exc: trading.OrderError) -> HTTPException:
    missing = exc.code in ("no_portfolio", "order_not_found")
    return HTTPException(status.HTTP_404_NOT_FOUND if missing else status.HTTP_400_BAD_REQUEST, exc.detail())


def _order_out(order: Order, instrument: Instrument | None) -> OrderOut:
    def num(value):
        return float(value) if value is not None else None

    return OrderOut(
        id=order.id,
        symbol=order.symbol,
        name=instrument.name if instrument else None,
        currency=instrument.currency if instrument else None,
        side=order.side,
        type=order.type,
        quantity=order.quantity,
        price=num(order.price),
        status=order.status,
        placed_at=order.placed_at,
        placed_on=order.placed_on,
        reserved=num(order.reserved),
        filled_on=order.filled_on,
        fill_price=num(order.fill_price),
        fill_amount=num(order.fill_amount),
        fee=num(order.fee),
        note=order.note,
        closed_at=order.closed_at,
        reason=order.reason,
        stop_loss=num(order.stop_loss),
        take_profit=num(order.take_profit),
        parent_id=order.parent_id,
    )


def _find(session, user_id: str, portfolio_id: int | None) -> Portfolio:
    try:
        return trading.get_portfolio(session, user_id, portfolio_id)
    except trading.OrderError as exc:
        raise order_error(exc) from None


BenchmarkKey = Literal["sp500", "nasdaq", "msci_world", "cac40", "msci_emu"]


@router.get("", dependencies=[OWN_TURN])
def get_portfolio(
    session: SessionDep,
    settings: SettingsDep,
    user_id: CurrentUser,
    closing: ClosingDep,
    benchmark: BenchmarkKey = "sp500",
    portfolio_id: PortfolioId = None,
) -> PortfolioOut:
    """Summary, positions and allocation. Fills pending orders first (against new sessions)."""
    try:
        portfolio = portfolio_service.refresh(session, settings, user_id, portfolio_id)
    except trading.OrderError as exc:
        raise order_error(exc) from None
    portfolio_service.load_benchmark(session, settings, benchmark)
    s = portfolio_service.summary(session, portfolio, benchmark, closing)
    data = asdict(s)
    data["positions"] = [PositionOut(**p) for p in data["positions"]]
    data["allocation"] = {
        dim: [AllocationSlice(label=label, percent=pct) for label, pct in slices]
        for dim, slices in s.allocation.items()
    }
    data["journal"] = JournalOut(**data["journal"])
    return PortfolioOut(**data)


@router.get("/history", dependencies=[OWN_TURN])
def get_history(
    session: SessionDep,
    settings: SettingsDep,
    user_id: CurrentUser,
    closing: ClosingDep,
    benchmark: BenchmarkKey = "sp500",
    portfolio_id: PortfolioId = None,
) -> PortfolioHistory:
    """Daily value since the start (or last reset), next to an index. Call after GET /portfolio."""
    portfolio = _find(session, user_id, portfolio_id)
    portfolio_service.load_benchmark(session, settings, benchmark)
    h = portfolio_service.history(session, portfolio, benchmark, closing)
    session.commit()  # the portfolio may have just been created
    return PortfolioHistory(dates=h.dates, values=h.values, benchmark=h.benchmark, benchmark_key=h.benchmark_key)


def latest_orders(portfolio_id: int) -> Select[tuple[Order, Instrument]]:
    """The latest orders of each status, so that many filled ones never hide the few that were rejected."""
    newest = (Order.placed_at.desc(), Order.id.desc())
    ranked = (
        select(Order.id, func.row_number().over(partition_by=Order.status, order_by=newest).label("rank"))
        .where(Order.portfolio_id == portfolio_id)
        .subquery()
    )
    return (
        select(Order, Instrument)
        .join(ranked, ranked.c.id == Order.id)
        .join(Instrument, Instrument.symbol == Order.symbol)
        .where(ranked.c.rank <= ORDER_HISTORY_LIMIT)
        .order_by((Order.status != "pending"), *newest)
    )


@router.get("/orders")
def list_orders(session: SessionDep, user_id: CurrentUser, portfolio_id: PortfolioId = None) -> list[OrderOut]:
    """Pending orders first, then the most recent ones."""
    portfolio = _find(session, user_id, portfolio_id)
    return [_order_out(o, i) for o, i in session.execute(latest_orders(portfolio.id))]


@router.post("/orders", status_code=status.HTTP_201_CREATED)
def place_order(
    body: OrderIn,
    session: SessionDep,
    settings: SettingsDep,
    user_id: CurrentUser,
    portfolio_id: PortfolioId = None,
) -> OrderOut:
    instrument = load_instrument(session, settings, body.symbol)
    try:
        order = trading.place_order(
            session, user_id, instrument, body.side, body.type, body.quantity, body.price, body.note,
            stop_loss=body.stop_loss, take_profit=body.take_profit, portfolio_id=portfolio_id,
        )
    except trading.OrderError as exc:
        session.rollback()
        raise order_error(exc) from None
    return _order_out(order, instrument)


@router.delete("/orders/{order_id}")
def cancel_order(order_id: int, session: SessionDep, user_id: CurrentUser) -> OrderOut:
    try:
        order = trading.cancel_order(session, user_id, order_id)
    except trading.OrderError as exc:
        session.rollback()
        raise order_error(exc) from None
    return _order_out(order, session.get(Instrument, order.symbol))


@router.post("/reset", dependencies=[OWN_TURN])
def reset(
    session: SessionDep,
    settings: SettingsDep,
    user_id: CurrentUser,
    closing: ClosingDep,
    portfolio_id: PortfolioId = None,
) -> PortfolioOut:
    """Delete every order and start again with the portfolio's own starting cash."""
    try:
        trading.reset_portfolio(session, user_id, portfolio_id)
    except trading.OrderError as exc:
        raise order_error(exc) from None
    return get_portfolio(session, settings, user_id, closing, portfolio_id=portfolio_id)
