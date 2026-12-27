"""Paper trading: orders on fictitious money, filled against daily bars (no real-time data).

Rules (see also models.Order):
- An order can only fill on a session strictly after the day it was placed, so nobody can trade
  on a price that is already known. Market orders fill at that session's open.
- Limit buy: fills at the open if it is at or below the limit, else at the limit if the day's low
  reaches it. Limit sell and stop sell mirror that on the high / low.
- Whole shares for stocks; cryptocurrencies down to 8 decimals (a buy of at least 1 EUR). No
  short selling, no leverage. Amounts are in EUR, converted at the fill day's rate;
  prices stay in the instrument's currency.
- A simulated brokerage fee is charged on every fill (see fee_for): paid on top of a buy, taken
  out of a sell. It counts in the cost of the shares, so a round trip must beat it to gain.
- Pending buys reserve cash, pending sells reserve shares. A buy that no longer fits the cash
  when it fills (the price moved up) is rejected, never partially filled.
"""

import datetime as dt
import json
import math
from dataclasses import dataclass, field
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal

from sqlalchemy import delete, func, select, tuple_
from sqlalchemy.orm import Session

from app.models import DailyPrice, Instrument, Order, Portfolio
from app.services import crypto, fx
from app.services.profile import user_settings

INITIAL_CASH = Decimal("10000.00")  # of the portfolio everybody starts with
# What the others may start with, in EUR.
MIN_INITIAL_CASH = Decimal("100")
MAX_INITIAL_CASH = Decimal("10000000")
MAX_PORTFOLIOS = 10
MAX_PENDING_ORDERS = 50
MAX_ORDERS = 5000  # kept per portfolio, cancelled ones included; a reset clears them
MAX_SYMBOLS = 300  # different ones traded per portfolio: valuing it reads the prices of each
MAX_QUANTITY = 1_000_000
MAX_PRICE = Decimal(10) ** 9  # in any currency: no real price comes near it
# Cryptocurrencies: down to 8 decimals (a satoshi), and a buy of at least 1 EUR, so a tiny
# fraction never costs 0.00 once rounded to the cent.
FRACTION_DIGITS = 8
MIN_FRACTIONAL_BUY_EUR = Decimal("1")
CENT = Decimal("0.01")
SPLIT_THRESHOLD = Decimal("0.2")

# Simulated brokerage fees, like an online broker's: stocks 0.1 % of the amount, at least 1 EUR
# (so small orders cost proportionally more, as they do for real); cryptocurrencies 0.25 %, no
# minimum (a 1 EUR buy is allowed).
STOCK_FEE_RATE = Decimal("0.001")
STOCK_FEE_MIN = Decimal("1.00")
CRYPTO_FEE_RATE = Decimal("0.0025")
NOTE_MAX = 280

SIDES = ("buy", "sell", "short", "cover")
# Short selling (pro mode, stocks only): "short" sells shares the user doesn't hold, "cover" buys
# them back. The sale's cash is credited, but 150 % of the shorted shares' value stays blocked as
# collateral (SHORT_MARGIN), so new buys and shorts only use what is left.
SHORT_MARGIN = Decimal("1.5")
# Which way each side trades: shorts sell, covers buy (fill prices, same-day ordering).
DIRECTION = {"buy": "buy", "sell": "sell", "short": "sell", "cover": "buy"}
TYPES = ("market", "limit", "stop")


class OrderError(ValueError):
    """The order is refused. The site shows `code` + `params` in the user's language; the
    English message is a fallback for other clients."""

    def __init__(self, code: str, message: str, **params: object) -> None:
        super().__init__(message)
        self.code = code
        self.params = params

    def detail(self) -> dict[str, object]:
        return {"code": self.code, "params": self.params, "message": str(self)}


def money(value: Decimal | float) -> Decimal:
    return Decimal(str(value)).quantize(CENT, rounding=ROUND_HALF_UP)


def eur(value: Decimal) -> str:
    """English fallback messages: €12,345.67."""
    return f"€{value:,.2f}"


# --- Pure logic (unit tested) ------------------------------------------------------------


def fill_price(
    type_: str,
    side: str,
    price: Decimal | None,
    bar_open: Decimal,
    bar_low: Decimal,
    bar_high: Decimal,
) -> Decimal | None:
    """Price at which the order fills on this daily bar, or None if it doesn't fill."""
    if type_ == "market":
        return bar_open
    assert price is not None
    if type_ == "limit" and side == "buy":
        if bar_open <= price:
            return bar_open  # opened below the limit: better price
        return price if bar_low <= price else None
    if type_ == "limit" and side == "sell":
        if bar_open >= price:
            return bar_open
        return price if bar_high >= price else None
    if type_ == "stop" and side == "sell":
        if bar_open <= price:
            return bar_open  # gapped below the stop: sold at the open, worse than the stop
        return price if bar_low <= price else None
    if type_ == "stop" and side == "buy":  # a short's stop-loss: buy back if the price rises
        if bar_open >= price:
            return bar_open
        return price if bar_high >= price else None
    raise ValueError(f"unsupported order: {type_} {side}")


def split_factor(ref_price: Decimal | None, current_price: Decimal | None) -> Decimal:
    """How much the split-adjusted history rescaled the fill day's open since the fill.

    0.5 after a 2-for-1 split (each share bought is now 2 shares at half the price). Anything
    within 20 % is not a split (the smallest common one, 5-for-4, is -20 %) but a source switch
    (Yahoo vs Massive rounding) or a bar that was still partial at fill time: treated as 1.
    """
    if not ref_price or not current_price:
        return Decimal(1)
    factor = current_price / ref_price
    return Decimal(1) if abs(factor - 1) < SPLIT_THRESHOLD else factor


def fee_for(amount: Decimal, fractional: bool) -> Decimal:
    """The simulated brokerage fee on an order of `amount` EUR."""
    if fractional:
        return money(amount * CRYPTO_FEE_RATE)
    return max(money(amount * STOCK_FEE_RATE), STOCK_FEE_MIN)


def _snap(quantity: Decimal) -> Decimal:
    """Whole shares stay whole after a split adjustment despite price rounding."""
    nearest = quantity.to_integral_value()
    return nearest if abs(quantity - nearest) < Decimal("0.001") else quantity


@dataclass
class Fill:
    symbol: str
    side: str
    quantity: Decimal
    amount: Decimal  # EUR
    filled_on: dt.date
    factor: Decimal = Decimal(1)  # see split_factor
    fee: Decimal = Decimal(0)  # EUR

    @property
    def shares(self) -> Decimal:
        """Quantity on today's (split-adjusted) scale. Unsplit quantities stay exact: snapping
        is for split rounding, and would turn 0.9995 BTC into 1."""
        if self.factor == 1:
            return Decimal(self.quantity)
        return _snap(Decimal(self.quantity) / self.factor)


@dataclass
class Position:
    symbol: str
    quantity: Decimal = Decimal(0)
    # EUR paid for the shares still held (average cost method). Short positions: negative
    # quantity, and minus what their sale brought in.
    cost: Decimal = Decimal(0)

    def sellable(self, fractional: bool = False) -> Decimal:
        """Whole shares (a split can leave a fraction, which orders can't sell), or the whole
        holding down to 8 decimals for cryptocurrencies."""
        if fractional:
            return self.quantity.quantize(Decimal(1).scaleb(-FRACTION_DIGITS), rounding=ROUND_DOWN)
        return Decimal(math.floor(self.quantity))


def is_fractional(instrument_type: str | None) -> bool:
    return instrument_type == crypto.TYPE


def valid_quantity(quantity: Decimal, fractional: bool) -> bool:
    if not 0 < quantity <= MAX_QUANTITY:
        return False
    if fractional:
        return -quantity.normalize().as_tuple().exponent <= FRACTION_DIGITS
    return quantity == quantity.to_integral_value()


@dataclass
class ClosedTrade:
    """One sell: what it brought in (net of fees) against what the shares sold had cost."""

    symbol: str
    filled_on: dt.date
    gain: Decimal  # EUR, fees included
    cost: Decimal  # EUR, fees included

    @property
    def percent(self) -> float:
        return float(self.gain / self.cost * 100) if self.cost else 0.0


@dataclass
class Book:
    positions: dict[str, Position] = field(default_factory=dict)
    realized: Decimal = Decimal(0)  # EUR, on sells, net of fees
    cash_flow: Decimal = Decimal(0)  # EUR: sells minus buys, net of fees
    fees: Decimal = Decimal(0)  # EUR, every fee paid
    trades: list[ClosedTrade] = field(default_factory=list)


def add_fill(book: Book, f: Fill) -> None:
    """One more fill, after those already in the book."""
    pos = book.positions.setdefault(f.symbol, Position(f.symbol))
    shares = f.shares
    book.fees += f.fee
    if f.side == "short":
        proceeds = f.amount - f.fee
        pos.quantity -= shares
        pos.cost -= proceeds
        book.cash_flow += proceeds
        return
    if f.side == "cover":
        shares = min(shares, -pos.quantity)
        credit = -pos.cost * shares / -pos.quantity if pos.quantity else Decimal(0)
        paid = f.amount + f.fee
        book.realized += credit - paid
        book.cash_flow -= paid
        book.trades.append(ClosedTrade(f.symbol, f.filled_on, credit - paid, credit))
        pos.quantity += shares
        pos.cost += credit
        if abs(pos.quantity) < Decimal(1).scaleb(-FRACTION_DIGITS):
            del book.positions[f.symbol]
        return
    if f.side == "buy":
        pos.quantity += shares
        pos.cost += f.amount + f.fee
        book.cash_flow -= f.amount + f.fee
        return
    shares = min(shares, pos.quantity)
    cost_out = pos.cost * shares / pos.quantity if pos.quantity else Decimal(0)
    proceeds = f.amount - f.fee
    book.realized += proceeds - cost_out
    book.cash_flow += proceeds
    book.trades.append(ClosedTrade(f.symbol, f.filled_on, proceeds - cost_out, cost_out))
    pos.quantity -= shares
    pos.cost -= cost_out
    # Below a satoshi: rounding dust, not a holding (0.0001 BTC is a few euros).
    if pos.quantity < Decimal(1).scaleb(-FRACTION_DIGITS):
        del book.positions[f.symbol]


def build_book(fills: list[Fill]) -> Book:
    """Positions and realized P&L from fills in chronological order."""
    book = Book()
    for f in fills:
        add_fill(book, f)
    return book


# --- Database ------------------------------------------------------------------------------


def portfolios(session: Session, user_id: str) -> list[Portfolio]:
    """The user's portfolios, oldest first; the first one is created with INITIAL_CASH on first use."""
    stmt = select(Portfolio).where(Portfolio.user_id == user_id).order_by(Portfolio.id)
    found = list(session.scalars(stmt))
    if not found:
        # The lock on their settings: two first requests at once must not create two.
        user_settings(session, user_id, lock=True)
        found = list(session.scalars(stmt))
        if not found:
            found = [_new_portfolio(session, user_id, None, INITIAL_CASH)]
    return found


def _new_portfolio(session: Session, user_id: str, name: str | None, initial_cash: Decimal) -> Portfolio:
    portfolio = Portfolio(
        user_id=user_id, name=name, initial_cash=initial_cash, cash=initial_cash, started_on=dt.date.today()
    )
    session.add(portfolio)
    session.flush()
    return portfolio


def create_portfolio(
    session: Session, user_id: str, name: str, initial_cash: Decimal, *, mcp: bool = False
) -> Portfolio:
    if not MIN_INITIAL_CASH <= initial_cash <= MAX_INITIAL_CASH:
        raise OrderError(
            "bad_initial_cash",
            f"Start with {eur(MIN_INITIAL_CASH)} to {eur(MAX_INITIAL_CASH)}",
            min=float(MIN_INITIAL_CASH),
            max=float(MAX_INITIAL_CASH),
        )
    user_settings(session, user_id, lock=True)  # two creations at once: counted one after the other
    if len(portfolios(session, user_id)) >= MAX_PORTFOLIOS:
        raise OrderError("too_many_portfolios", f"At most {MAX_PORTFOLIOS} portfolios", max=MAX_PORTFOLIOS)
    portfolio = _new_portfolio(session, user_id, name, money(initial_cash))
    portfolio.mcp = mcp
    session.commit()
    return portfolio


def delete_portfolio(session: Session, user_id: str, portfolio_id: int) -> None:
    """Its orders go with it. The last one stays: it can be reset instead."""
    user_settings(session, user_id, lock=True)
    portfolio = get_portfolio(session, user_id, portfolio_id, lock=True)
    if len(portfolios(session, user_id)) == 1:
        raise OrderError("last_portfolio", "Keep at least one portfolio")
    session.delete(portfolio)
    session.commit()


def get_portfolio(
    session: Session, user_id: str, portfolio_id: int | None = None, *, lock: bool = False
) -> Portfolio:
    """One of the user's portfolios (their first by default); someone else's is "not found".

    `lock` takes a row lock until commit: every write path locks it, so two requests on the same
    portfolio (or a request and the nightly job) never fill or reserve against the same cash twice.
    """
    if portfolio_id is None:
        portfolio_id = portfolios(session, user_id)[0].id
    stmt = select(Portfolio).where(Portfolio.id == portfolio_id, Portfolio.user_id == user_id)
    if lock:
        # populate_existing: the cash as it is once the lock is ours, not as first read.
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    portfolio = session.scalar(stmt)
    if portfolio is None:
        raise OrderError("no_portfolio", "Portfolio not found")
    return portfolio


def fills(session: Session, portfolio_id: int) -> list[Fill]:
    rows = session.scalars(
        select(Order)
        .where(Order.portfolio_id == portfolio_id, Order.status == "filled")
        .order_by(Order.filled_on, Order.closed_at, Order.id)
    ).all()
    keys = {(o.symbol, o.filled_on) for o in rows}
    current = (
        dict(
            ((s, d), c)
            for s, d, c in session.execute(
                select(DailyPrice.symbol, DailyPrice.date, DailyPrice.open).where(
                    tuple_(DailyPrice.symbol, DailyPrice.date).in_(keys)
                )
            )
        )
        if keys
        else {}
    )
    return [
        Fill(
            symbol=o.symbol,
            side=o.side,
            quantity=o.quantity,
            amount=o.fill_amount or Decimal(0),
            filled_on=o.filled_on,  # type: ignore[arg-type]
            factor=split_factor(o.ref_open, current.get((o.symbol, o.filled_on))),
            fee=o.fee or Decimal(0),
        )
        for o in rows
    ]


def pending_orders(session: Session, portfolio_id: int) -> list[Order]:
    return list(
        session.scalars(
            select(Order)
            .where(Order.portfolio_id == portfolio_id, Order.status == "pending")
            .order_by(Order.placed_at, Order.id)
        )
    )


def reserved_cash(pending: list[Order], exclude: Order | None = None) -> Decimal:
    return sum(
        (o.reserved or Decimal(0) for o in pending if o.side != "sell" and o is not exclude),
        Decimal(0),
    )


def last_close(session: Session, symbol: str) -> DailyPrice | None:
    return session.scalar(
        select(DailyPrice).where(DailyPrice.symbol == symbol).order_by(DailyPrice.date.desc()).limit(1)
    )


def short_collateral(session: Session, book: Book) -> Decimal:
    """Cash blocked by open short positions: SHORT_MARGIN times their value at the last close."""
    total = Decimal(0)
    today = dt.date.today()
    for pos in book.positions.values():
        if pos.quantity >= 0:
            continue
        latest = last_close(session, pos.symbol)
        instrument = session.get(Instrument, pos.symbol)
        value = (
            fx.Converter(session, instrument.currency if instrument else None).to_eur(
                float(latest.close) * float(-pos.quantity), today
            )
            if latest
            else None
        )
        # No price or rate: the sale's own amount stands in for the value.
        total += money(value) if value is not None else -pos.cost
    return money(total * SHORT_MARGIN)


def place_order(
    session: Session,
    user_id: str,
    instrument: Instrument,
    side: str,
    type_: str,
    quantity: Decimal,
    price: Decimal | None,
    note: str | None = None,
    *,
    stop_loss: Decimal | None = None,
    take_profit: Decimal | None = None,
    portfolio_id: int | None = None,
) -> Order:
    """Validate and record a pending order. `instrument` must have its history loaded.

    A buy can carry its exits: `stop_loss` below the price, `take_profit` above it (instrument's
    currency), placed as two sells once the buy fills (see _place_exits)."""
    if side not in SIDES or type_ not in TYPES:
        raise OrderError("unknown_type", "Unknown order type")
    if type_ == "stop" and side not in ("sell", "cover"):
        raise OrderError("stop_sell_only", "Stop orders can only sell (stop-loss)")
    quantity = Decimal(quantity)
    fractional = is_fractional(instrument.type)
    if side in ("short", "cover") and fractional:
        raise OrderError("short_stocks_only", "Only stocks can be sold short")
    if not valid_quantity(quantity, fractional):
        if fractional:
            raise OrderError(
                "bad_fraction",
                f"Quantity must be above 0, with at most {FRACTION_DIGITS} decimals",
                digits=FRACTION_DIGITS,
            )
        raise OrderError(
            "bad_quantity", f"Quantity must be a whole number from 1 to {MAX_QUANTITY:,}", max=MAX_QUANTITY
        )
    if (stop_loss is not None or take_profit is not None) and side != "buy":
        raise OrderError("exits_buy_only", "A stop-loss and a target can only be attached to a buy")
    if any(p is not None and not 0 < p <= MAX_PRICE for p in (stop_loss, take_profit)):
        raise OrderError("bad_price", "Enter a price above 0")
    if type_ == "market":
        price = None
    elif price is None or not 0 < price <= MAX_PRICE:
        raise OrderError("bad_price", "Enter a price above 0")

    portfolio = get_portfolio(session, user_id, portfolio_id, lock=True)
    pending = pending_orders(session, portfolio.id)
    if len(pending) >= MAX_PENDING_ORDERS:
        raise OrderError(
            "too_many_pending",
            f"At most {MAX_PENDING_ORDERS} pending orders: cancel one first",
            max=MAX_PENDING_ORDERS,
        )
    kept = session.scalar(select(func.count()).select_from(Order).where(Order.portfolio_id == portfolio.id)) or 0
    if kept >= MAX_ORDERS:
        raise OrderError("too_many_orders", f"At most {MAX_ORDERS} orders: reset the portfolio", max=MAX_ORDERS)
    traded = held_symbols(session, portfolio.id)
    if instrument.symbol not in traded and len(traded) >= MAX_SYMBOLS:
        raise OrderError("too_many_symbols", f"At most {MAX_SYMBOLS} different stocks", max=MAX_SYMBOLS)

    latest = last_close(session, instrument.symbol)
    if latest is None:
        raise OrderError("no_price", "No price for this stock yet")
    reference = price if price is not None else latest.close
    if stop_loss is not None and stop_loss >= reference:
        raise OrderError("stop_above_price", "The stop-loss must be below the buy price", price=float(reference))
    if take_profit is not None and take_profit <= reference:
        raise OrderError("target_below_price", "The target must be above the buy price", price=float(reference))
    today = dt.date.today()
    reserved: Decimal | None = None
    book = build_book(fills(session, portfolio.id))
    held = book.positions.get(instrument.symbol)
    held_qty = held.quantity if held else Decimal(0)

    if side == "short":
        if not user_settings(session, user_id).pro_unlocked:
            raise OrderError("pro_required", "Short selling needs pro mode")
        if held_qty > 0:
            raise OrderError("short_while_long", "Sell the shares you hold before shorting", symbol=instrument.symbol)
        unit = price if price is not None else latest.close
        estimate = fx.Converter(session, instrument.currency).to_eur(float(unit) * float(quantity), today)
        if estimate is None:
            raise OrderError("no_rate", "No exchange rate for this currency")
        # The sale brings its amount in, the collateral blocks 150 % of it: half of it is needed.
        reserved = money(money(estimate) * (SHORT_MARGIN - 1)) + fee_for(money(estimate), False)
        available = portfolio.cash - reserved_cash(pending) - short_collateral(session, book)
        if reserved > available:
            raise OrderError(
                "insufficient_funds",
                f"Insufficient funds: about {eur(reserved)} needed, {eur(available)} available",
                needed=float(reserved),
                available=float(available),
            )
    elif side == "cover":
        engaged = sum(
            (o.quantity for o in pending if o.side == "cover" and o.symbol == instrument.symbol),
            Decimal(0),
        )
        coverable = max(-held_qty - engaged, Decimal(0))
        if quantity > coverable:
            raise OrderError(
                "too_many_to_cover",
                f"You can buy back at most {coverable.normalize():f} shares of {instrument.symbol}",
                coverable=float(coverable),
                symbol=instrument.symbol,
            )
        unit = price if price is not None else latest.close
        estimate = fx.Converter(session, instrument.currency).to_eur(float(unit) * float(quantity), today)
        if estimate is None:
            raise OrderError("no_rate", "No exchange rate for this currency")
        # Covering frees its collateral: only the cash itself is checked at the fill.
        reserved = money(estimate) + fee_for(money(estimate), False)
    elif side == "buy" and held_qty < 0:
        raise OrderError("buy_while_short", "Buy back the shorted shares first", symbol=instrument.symbol)
    elif side == "buy":
        unit = price if price is not None else latest.close
        estimate = fx.Converter(session, instrument.currency).to_eur(float(unit) * float(quantity), today)
        if estimate is None:
            raise OrderError("no_rate", "No exchange rate for this currency")
        if fractional and money(estimate) < MIN_FRACTIONAL_BUY_EUR:
            raise OrderError(
                "below_minimum",
                f"Buy at least {eur(MIN_FRACTIONAL_BUY_EUR)} worth",
                minimum=float(MIN_FRACTIONAL_BUY_EUR),
            )
        reserved = money(estimate) + fee_for(money(estimate), fractional)
        available = portfolio.cash - reserved_cash(pending) - short_collateral(session, book)
        if reserved > available:
            raise OrderError(
                "insufficient_funds",
                f"Insufficient funds: about {eur(reserved)} needed, {eur(available)} available",
                needed=float(reserved),
                available=float(available),
            )
    else:
        engaged = sum(
            (o.quantity for o in pending if o.side == "sell" and o.symbol == instrument.symbol),
            Decimal(0),
        )
        sellable = max((held.sellable(fractional) if held else Decimal(0)) - engaged, Decimal(0))
        if quantity > sellable:
            unit = "units" if fractional else "shares"
            raise OrderError(
                "too_many_units" if fractional else "too_many_shares",
                f"You can sell at most {sellable.normalize():f} {unit} of {instrument.symbol}"
                + (f" ({engaged.normalize():f} already in a pending order)" if engaged else ""),
                sellable=float(sellable),
                engaged=float(engaged),
                symbol=instrument.symbol,
            )

    order = Order(
        portfolio_id=portfolio.id,
        symbol=instrument.symbol,
        side=side,
        type=type_,
        quantity=quantity,
        price=price,
        status="pending",
        placed_on=today,
        reserved=reserved,
        note=(note or "").strip()[:NOTE_MAX] or None,
        stop_loss=stop_loss,
        take_profit=take_profit,
    )
    session.add(order)
    session.commit()
    return order


def cancel_order(session: Session, user_id: str, order_id: int) -> Order:
    portfolio_id = session.scalar(
        select(Order.portfolio_id)
        .join(Portfolio, Portfolio.id == Order.portfolio_id)
        .where(Order.id == order_id, Portfolio.user_id == user_id)
    )
    if portfolio_id is None:
        raise OrderError("order_not_found", "Order not found")
    get_portfolio(session, user_id, portfolio_id, lock=True)
    order = session.get(Order, order_id)
    if order is None:
        raise OrderError("order_not_found", "Order not found")
    if order.status != "pending":
        raise OrderError("order_not_pending", "This order is no longer pending")
    order.status = "cancelled"
    order.reserved = None
    order.closed_at = dt.datetime.now(dt.UTC)
    session.commit()
    return order


def reset_portfolio(session: Session, user_id: str, portfolio_id: int | None = None) -> Portfolio:
    """Every order deleted, back to the portfolio's own starting cash."""
    portfolio = get_portfolio(session, user_id, portfolio_id, lock=True)
    session.execute(delete(Order).where(Order.portfolio_id == portfolio.id))
    portfolio.cash = portfolio.initial_cash
    portfolio.started_on = dt.date.today()
    session.commit()
    return portfolio


def _reject(order: Order, code: str, **params: object) -> None:
    """`reason` holds {code, params} as JSON (160 chars): the site words it in the user's language."""
    order.status = "rejected"
    order.reason = json.dumps({"code": code, "params": params}, separators=(",", ":"))[:160]
    order.reserved = None
    order.closed_at = dt.datetime.now(dt.UTC)


def _place_exits(session: Session, buy: Order) -> None:
    """A filled buy's stop-loss and target, as sells from the next session on."""
    for type_, price in (("stop", buy.stop_loss), ("limit", buy.take_profit)):
        if price is not None:
            session.add(
                Order(
                    portfolio_id=buy.portfolio_id,
                    symbol=buy.symbol,
                    side="sell",
                    type=type_,
                    quantity=buy.quantity,
                    price=price,
                    status="pending",
                    placed_on=buy.filled_on,
                    parent_id=buy.id,
                )
            )


def _cancel_siblings(session: Session, exit_: Order) -> None:
    """One exit filled: the other one (one-cancels-the-other) is cancelled."""
    for other in session.scalars(
        select(Order).where(Order.parent_id == exit_.parent_id, Order.id != exit_.id, Order.status == "pending")
    ):
        other.status = "cancelled"
        other.closed_at = dt.datetime.now(dt.UTC)


def process_portfolio(session: Session, user_id: str, portfolio_id: int) -> tuple[int, int]:
    """Fill (or reject) the portfolio's pending orders against the bars stored since they were placed.

    Orders are applied in the order they would have happened: by fill day, sells before buys on
    the same day (their cash is available at the open), then by placement time.
    Returns (filled, rejected).
    """
    portfolio = get_portfolio(session, user_id, portfolio_id, lock=True)
    pending = pending_orders(session, portfolio_id)
    if not pending:
        session.commit()
        return 0, 0

    candidates: list[tuple[dt.date, int, dt.datetime, int, Order, DailyPrice, Decimal]] = []
    for order in pending:
        bars = session.scalars(
            select(DailyPrice)
            .where(DailyPrice.symbol == order.symbol, DailyPrice.date > order.placed_on)
            .order_by(DailyPrice.date)
        )
        for bar in bars:
            direction = DIRECTION[order.side]
            price = fill_price(order.type, direction, order.price, bar.open, bar.low, bar.high)
            if price is not None:
                side_rank = 0 if direction == "sell" else 1
                candidates.append(
                    (bar.date, side_rank, order.placed_at, order.id, order, bar, price)
                )
                break
    candidates.sort(key=lambda c: c[:4])

    instruments = {
        symbol: (currency, instrument_type)
        for symbol, currency, instrument_type in session.execute(
            select(Instrument.symbol, Instrument.currency, Instrument.type).where(
                Instrument.symbol.in_({o.symbol for o in pending})
            )
        )
    }
    converters: dict[str | None, fx.Converter] = {}
    filled = rejected = 0
    for day, _, _, _, order, bar, price in candidates:
        if order.status != "pending":
            continue  # cancelled above: its sibling exit filled first
        currency, instrument_type = instruments.get(order.symbol, (None, None))
        converter = converters.setdefault(currency, fx.Converter(session, currency))
        in_eur = converter.to_eur(float(price) * float(order.quantity), day)
        if in_eur is None:
            continue  # no exchange rate yet: retried on the next run
        amount = money(in_eur)
        fee = fee_for(amount, is_fractional(instrument_type))

        if order.side == "short":
            session.flush()
            book = build_book(fills(session, portfolio.id))
            still_pending = [o for o in pending if o.status == "pending"]
            needed = money(amount * (SHORT_MARGIN - 1)) + fee
            available = (
                portfolio.cash - reserved_cash(still_pending, exclude=order) - short_collateral(session, book)
            )
            held = book.positions.get(order.symbol)
            if held and held.quantity > 0:
                _reject(order, "short_while_long", symbol=order.symbol)
                rejected += 1
                continue
            if needed > available:
                _reject(
                    order,
                    "insufficient_funds_on",
                    day=day.isoformat(),
                    needed=float(needed),
                    available=float(available),
                )
                rejected += 1
                continue
            portfolio.cash += amount - fee
        elif order.side == "cover":
            session.flush()
            held = build_book(fills(session, portfolio.id)).positions.get(order.symbol)
            if not held or order.quantity > -held.quantity:
                _reject(order, "not_enough_shares")
                rejected += 1
                continue
            if amount + fee > portfolio.cash:
                _reject(
                    order,
                    "insufficient_funds_on",
                    day=day.isoformat(),
                    needed=float(amount + fee),
                    available=float(portfolio.cash),
                )
                rejected += 1
                continue
            portfolio.cash -= amount + fee
        elif order.side == "buy":
            still_pending = [o for o in pending if o.status == "pending"]
            available = portfolio.cash - reserved_cash(still_pending, exclude=order)
            if amount + fee > available:
                _reject(
                    order,
                    "insufficient_funds_on",
                    day=day.isoformat(),
                    needed=float(amount + fee),
                    available=float(available),
                )
                rejected += 1
                continue
            portfolio.cash -= amount + fee
        else:
            session.flush()
            held = build_book(fills(session, portfolio.id)).positions.get(order.symbol)
            if order.quantity > (held.sellable(is_fractional(instrument_type)) if held else 0):
                _reject(order, "not_enough_shares")
                rejected += 1
                continue
            portfolio.cash += amount - fee

        order.status = "filled"
        order.filled_on = day
        order.fill_price = price
        order.fill_amount = amount
        order.fee = fee
        # The open, not the close: it is final once the session has started, while the stored
        # bar of a session in progress (Yahoo) has a provisional close.
        order.ref_open = bar.open
        order.reserved = None
        order.closed_at = dt.datetime.now(dt.UTC)
        filled += 1
        if order.side == "buy" and (order.stop_loss is not None or order.take_profit is not None):
            _place_exits(session, order)
        if order.parent_id is not None:
            _cancel_siblings(session, order)
        session.flush()

    session.commit()
    return filled, rejected


def process_all(session: Session) -> str:
    """Nightly job step: every portfolio with pending orders."""
    found = session.execute(
        select(Portfolio.user_id, Portfolio.id).where(
            Portfolio.id.in_(select(Order.portfolio_id).where(Order.status == "pending"))
        )
    ).all()
    filled = rejected = failed = 0
    for user_id, portfolio_id in found:
        try:
            f, r = process_portfolio(session, user_id, portfolio_id)
        except OrderError:  # deleted since the list was read
            session.rollback()
            continue
        except Exception:  # one portfolio must not stop everybody else's orders
            session.rollback()
            failed += 1
            continue
        filled += f
        rejected += r
    status = f"error: {failed} failed out of" if failed else "ok:"
    return f"{status} {len(found)} portfolios, {filled} filled, {rejected} rejected"


def held_symbols(session: Session, portfolio_id: int) -> set[str]:
    """Symbols the portfolio holds or has pending orders on (to refresh before valuing them)."""
    return set(
        session.scalars(
            select(Order.symbol)
            .where(Order.portfolio_id == portfolio_id, Order.status.in_(("pending", "filled")))
            .distinct()
        )
    )
