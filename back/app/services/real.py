"""Real accounts (PEA, CTO, crypto): positions and results rebuilt from the user's trades, in EUR.

The trades are what the broker executed (typed in or imported); nothing is simulated here. Average
cost method: a sale takes the average cost of the shares held in that account.
"""

import datetime as dt
from dataclasses import dataclass, field
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import limits
from app.models import Account, Instrument, RealTrade
from app.services import fx
from app.services.portfolio import PositionView, value_positions

ACCOUNT_KINDS = ("pea", "cto", "crypto")
TRADE_KINDS = ("buy", "sell", "dividend", "bonus")
MAX_ACCOUNTS = 10
MAX_TRADES = 20_000  # per user, all accounts together
# Different securities per user, sold ones included: valuing them reads years of prices for each.
MAX_SYMBOLS = 200
OLDEST = dt.date(1970, 1, 1)
MAX_LOOKUPS = 200  # securities looked up on Yahoo per imported file; the next import goes on
DUST = 1e-9  # what's left of a position sold in fractions


class TradeError(ValueError):
    def __init__(self, code: str, message: str, **params: object):
        super().__init__(message)
        self.code, self.params = code, params

    def detail(self) -> dict:
        return {"code": self.code, "params": self.params, "message": str(self)}


@dataclass
class Closed:
    """One sale: what it brought in (net) against the average cost of the shares sold."""

    symbol: str
    day: dt.date
    gain: float  # EUR, fees and taxes included
    cost: float
    # Whether the plan's stop was kept: None without a stop (or in another currency); False when
    # the shares went for clearly less than the stop (2 % slack for gaps and slippage).
    stop_kept: bool | None = None

    @property
    def percent(self) -> float | None:
        # None for free shares (nothing paid): no percentage of nothing.
        return self.gain / self.cost * 100 if self.cost > 0.005 else None


@dataclass
class Book:
    holdings: dict[str, list[float]] = field(default_factory=dict)  # symbol: [quantity, cost EUR]
    realized: float = 0.0  # sales net of fees and taxes, minus the average cost of what was sold
    dividends: float = 0.0  # net of withholding tax
    fees: float = 0.0
    taxes: float = 0.0
    closed: list[Closed] = field(default_factory=list)


def build(trades: list[RealTrade]) -> Book:
    book = Book()
    stops: dict[str, tuple[float, str | None]] = {}  # symbol: the latest buy's stop and currency
    for t in sorted(trades, key=lambda t: (t.traded_at, t.id or 0)):
        qty, amount, fee, tax = float(t.quantity), float(t.amount), float(t.fee), float(t.tax)
        book.fees += fee
        book.taxes += tax
        pos = book.holdings.setdefault(t.symbol, [0.0, 0.0])
        if t.kind == "buy":
            pos[0] += qty
            pos[1] += amount + fee + tax
            if t.stop is not None:
                stops[t.symbol] = (float(t.stop), t.price_currency)
        elif t.kind == "sell":
            sold = min(qty, pos[0])
            part = pos[1] / pos[0] * sold if pos[0] > DUST else 0.0
            pos[0] -= sold
            pos[1] -= part
            gain = amount - fee - tax - part
            book.realized += gain
            stop = stops.get(t.symbol)
            kept = None
            if stop and t.price is not None and t.price_currency == stop[1]:
                kept = float(t.price) >= stop[0] * 0.98
            book.closed.append(Closed(t.symbol, t.traded_at.date(), gain, part, kept))
            if pos[0] <= DUST:
                stops.pop(t.symbol, None)
        elif t.kind == "dividend":
            book.dividends += amount - tax
        elif t.kind == "bonus":  # shares offered, or a refund of what they cost
            pos[0] += qty
            pos[1] -= amount
    book.holdings = {s: p for s, p in book.holdings.items() if p[0] > DUST}
    return book


def accounts(session: Session, user_id: str) -> list[Account]:
    return list(session.scalars(select(Account).where(Account.user_id == user_id).order_by(Account.id)))


def get_account(session: Session, user_id: str, account_id: int) -> Account:
    account = session.get(Account, account_id)
    if account is None or account.user_id != user_id:
        raise TradeError("no_account", "Unknown account")
    return account


def trades(session: Session, user_id: str, account_id: int | None = None) -> list[RealTrade]:
    stmt = select(RealTrade).where(RealTrade.user_id == user_id)
    if account_id is not None:
        stmt = stmt.where(RealTrade.account_id == account_id)
    return list(session.scalars(stmt.order_by(RealTrade.traded_at.desc(), RealTrade.id.desc())))


def room(session: Session, user_id: str) -> int:
    """How many more trades the user may store."""
    count = select(func.count()).select_from(RealTrade).where(RealTrade.user_id == user_id)
    return MAX_TRADES - (session.scalar(count) or 0)


def traded(session: Session, user_id: str) -> set[str]:
    """Every security the user ever recorded a trade in."""
    return set(session.scalars(select(RealTrade.symbol).where(RealTrade.user_id == user_id).distinct()))


@dataclass
class Summary:
    positions: list[PositionView]
    value: float  # positions at the latest prices
    cost: float
    unrealized: float
    realized: float
    dividends: float
    fees: float
    taxes: float
    plans: dict[str, dict]  # held symbol: the plan of its latest buy that has one
    journal: dict
    closed: list[Closed]  # latest first


def plans(trades: list[RealTrade], held: set[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for t in sorted(trades, key=lambda t: (t.traded_at, t.id or 0)):
        if t.kind == "buy" and t.symbol in held and (t.stop is not None or t.target is not None or t.note):
            out[t.symbol] = {
                "stop": float(t.stop) if t.stop is not None else None,
                "target": float(t.target) if t.target is not None else None,
                "currency": t.price_currency,
                "note": t.note,
                "date": t.traded_at.date().isoformat(),
            }
    return out


def _mean(values: list[float | None]) -> float | None:
    known = [v for v in values if v is not None]
    return sum(known) / len(known) if known else None


def journal(closed: list[Closed]) -> dict:
    """The scoreboard of the sales: hit rate, average gain and loss, payoff, worst loss, stops kept."""
    wins = [c for c in closed if c.gain > 0]
    losses = [c for c in closed if c.gain <= 0]
    avg_win = sum(c.gain for c in wins) / len(wins) if wins else None
    avg_loss = sum(c.gain for c in losses) / len(losses) if losses else None
    with_stop = [c for c in closed if c.stop_kept is not None]
    return {
        "trades": len(closed),
        "wins": len(wins),
        "win_rate": len(wins) / len(closed) * 100 if closed else None,
        "average_gain": _mean([c.percent for c in wins]),
        "average_loss": _mean([c.percent for c in losses]),
        # Average gain over average loss, in EUR: above 1, a win pays more than a loss costs.
        "payoff": avg_win / -avg_loss if avg_win is not None and avg_loss else None,
        "worst": min((c.gain for c in losses), default=None),
        "stops": len(with_stop),
        "stops_kept": sum(1 for c in with_stop if c.stop_kept),
    }


def summary(session: Session, user_id: str, account_id: int | None = None, closing: bool = False) -> Summary:
    """One account, or all of them (the paper portfolio is never part of it)."""
    rows = trades(session, user_id, account_id)
    book = build(rows)
    views = value_positions(session, {s: (p[0], p[1]) for s, p in book.holdings.items()}, closing)
    value = sum(v.value or 0 for v in views)
    for v in views:
        v.weight = v.value / value * 100 if v.value is not None and value else None
    views.sort(key=lambda v: -(v.value or 0))
    cost = sum(v.cost for v in views)
    return Summary(
        positions=views,
        value=value,
        cost=cost,
        unrealized=sum(v.pnl or 0 for v in views),
        realized=book.realized,
        dividends=book.dividends,
        fees=book.fees,
        taxes=book.taxes,
        plans=plans(rows, set(book.holdings)),
        journal=journal(book.closed),
        closed=list(reversed(book.closed)),
    )


def add_trade(
    session: Session,
    user_id: str,
    account: Account,
    instrument: Instrument,
    kind: str,
    traded_on: dt.date,
    quantity: Decimal,
    price: Decimal | None,
    amount: Decimal | None,
    fee: Decimal,
    tax: Decimal,
    note: str | None,
    stop: Decimal | None = None,
    target: Decimal | None = None,
) -> RealTrade:
    """A trade typed in by the user: buys and sells from the price (instrument's currency),
    dividends and bonuses from their amount in EUR."""
    if kind not in TRADE_KINDS:
        raise TradeError("bad_kind", "Unknown operation")
    if room(session, user_id) <= 0:
        raise TradeError("too_many_trades", "Too many trades", max=MAX_TRADES)
    if traded_on > dt.date.today():
        raise TradeError("future_date", "The date is in the future")
    if traded_on < OLDEST:
        raise TradeError("date_too_old", "The date is too old")
    if fee < 0 or tax < 0:
        raise TradeError("bad_amount", "Fees and taxes can't be negative")
    known = traded(session, user_id)
    if instrument.symbol not in known and len(known) >= MAX_SYMBOLS:
        raise TradeError("too_many_symbols", f"At most {MAX_SYMBOLS} different stocks", max=MAX_SYMBOLS)
    if kind in ("buy", "sell"):
        if quantity <= 0 or price is None or price <= 0:
            raise TradeError("bad_trade", "Enter a quantity and a price above 0")
        local = float(quantity * price)
        eur = fx.Converter(session, instrument.currency).to_eur(local, traded_on)
        if eur is None:
            raise TradeError("no_rate", "No exchange rate for that day")
        amount = Decimal(str(round(eur, 2)))
        if kind == "buy" and stop is not None and stop >= price:
            raise TradeError("stop_above_price", "The stop-loss must be below the price", price=float(price))
        if kind == "buy" and target is not None and target <= price:
            raise TradeError("target_below_price", "The target must be above the price", price=float(price))
        if kind == "sell":
            held = build(trades(session, user_id, account.id)).holdings.get(instrument.symbol, [0.0])[0]
            if float(quantity) > held + DUST:
                raise TradeError(
                    "too_many_units", "You don't hold that many shares", sellable=held, symbol=instrument.symbol, engaged=0
                )
    else:
        if amount is None or amount <= 0:
            raise TradeError("bad_amount", "Enter an amount above 0")
        quantity = quantity if quantity > 0 else Decimal(0)
    trade = RealTrade(
        account_id=account.id,
        user_id=user_id,
        symbol=instrument.symbol,
        kind=kind,
        traded_at=dt.datetime.combine(traded_on, dt.time(12), tzinfo=dt.UTC),
        quantity=quantity,
        price=price if kind in ("buy", "sell") else None,
        price_currency=instrument.currency if kind in ("buy", "sell") else None,
        amount=amount,
        fee=fee,
        tax=tax,
        note=(note or "").strip()[:280] or None,
        stop=stop if kind == "buy" else None,
        target=target if kind == "buy" else None,
        source="manual",
    )
    session.add(trade)
    return trade


@dataclass
class TaxYear:
    year: int
    kind: str  # pea, cto or crypto: each has its own tax rules
    gains: float = 0.0  # EUR, the sales that made money, fees included
    losses: float = 0.0  # EUR, negative
    sales: int = 0
    dividends: float = 0.0  # net of withholding tax
    withheld: float = 0.0  # tax already taken on dividends and sales

    @property
    def net(self) -> float:
        return self.gains + self.losses


def tax_summary(session: Session, user_id: str) -> list[TaxYear]:
    """Realized gains and dividends by calendar year and account kind. Each account is costed on
    its own (the same stock in a PEA and a CTO has two average costs)."""
    rows: dict[tuple[int, str], TaxYear] = {}

    def row(year: int, kind: str) -> TaxYear:
        return rows.setdefault((year, kind), TaxYear(year, kind))

    for account in accounts(session, user_id):
        account_trades = trades(session, user_id, account.id)
        for c in build(account_trades).closed:
            r = row(c.day.year, account.kind)
            r.sales += 1
            if c.gain >= 0:
                r.gains += c.gain
            else:
                r.losses += c.gain
        for t in account_trades:
            if t.kind in ("dividend", "sell") and t.tax:
                row(t.traded_at.year, account.kind).withheld += float(t.tax)
            if t.kind == "dividend":
                row(t.traded_at.year, account.kind).dividends += float(t.amount) - float(t.tax)
    order = {k: i for i, k in enumerate(ACCOUNT_KINDS)}
    return sorted(rows.values(), key=lambda r: (-r.year, order.get(r.kind, 9)))

@dataclass
class ImportResult:
    imported: int
    duplicates: int  # already imported from an earlier file
    ignored: int  # transfers, card payments, interest
    unresolved: list[str]  # securities not found: to enter by hand


def import_trade_republic(session: Session, settings, user_id: str, account: Account, text: str) -> ImportResult:
    from app.providers import yahoo
    from app.providers.common import NotFoundError, ProviderError
    from app.services import instruments, tr_import

    parsed = tr_import.parse(text)
    known = set(
        session.scalars(
            select(RealTrade.external_id).where(RealTrade.account_id == account.id, RealTrade.external_id.is_not(None))
        )
    )
    symbols: dict[str, str | None] = {}
    unresolved: list[str] = []
    imported = duplicates = 0
    left = room(session, user_id)
    held = traded(session, user_id)
    for row in parsed.rows:
        if row.external_id in known:
            duplicates += 1
            continue
        if row.isin not in symbols:
            symbol = None
            try:
                if len(symbols) >= MAX_LOOKUPS or limits.import_lookups.wait(user_id):
                    raise ProviderError("too many securities looked up")
                symbol = tr_import.resolve(row.isin, row.name, row.crypto, yahoo.search)
                if symbol:
                    if symbol not in held and len(held) >= MAX_SYMBOLS:
                        raise ProviderError("too many different securities")
                    instruments.ensure_loaded(session, settings, symbol, visited=True)
                    held.add(symbol)
            except (NotFoundError, ProviderError):
                symbol = None
            symbols[row.isin] = symbol
            if symbol is None:
                unresolved.append(f"{row.name} ({row.isin})")
        symbol = symbols[row.isin]
        if symbol is None:
            continue
        if imported >= left:
            raise TradeError("too_many_trades", "Too many trades", max=MAX_TRADES)
        session.add(
            RealTrade(
                account_id=account.id,
                user_id=user_id,
                symbol=symbol,
                kind=row.kind,
                traded_at=row.at,
                quantity=row.quantity,
                price=row.price,
                price_currency=row.currency if row.price is not None else None,
                amount=row.amount,
                fee=row.fee,
                tax=row.tax,
                source=tr_import.SOURCE,
                external_id=row.external_id,
            )
        )
        known.add(row.external_id)
        imported += 1
    return ImportResult(imported, duplicates, parsed.ignored, unresolved)
