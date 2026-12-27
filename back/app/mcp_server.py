"""MCP server: the user's AI assistant (Claude, ChatGPT...) trades paper money in the portfolios
opened to it, at /mcp.

The user signs in with Clerk (OAuth) from the assistant, which then sends us its access token. That
token opens nothing else: the site's own routes refuse it (auth.py), and the tools below only reach
the portfolios with `mcp` set. Real accounts, resets and deletions have no tool, on purpose.
"""

import datetime as dt
import hashlib
import logging
import threading
import time
from collections import Counter
from collections.abc import Iterator
from contextlib import contextmanager
from decimal import Decimal
from typing import Annotated, Any, Literal

import httpx
from fastapi import HTTPException, Response
from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.provider import AccessToken
from mcp.server.auth.settings import AuthSettings
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.applications import Starlette

from app import limits
from app.auth import is_deleted
from app.config import Settings, get_settings
from app.db import get_session
from app.limits import CallLimit
from app.models import Instrument, Order, Portfolio
from app.routers.deps import load_instrument
from app.routers.search import search
from app.services import portfolio as portfolio_service
from app.services import trading
from app.services.quotes import build_quote, with_live

log = logging.getLogger(__name__)

VERIFY_URL = "https://api.clerk.com/v1/oauth_applications/access_tokens/verify"
TOKEN_CACHE = 60  # seconds a checked token is trusted: a withdrawn access stops within that time
CALLS_PER_MINUTE = 60
CALLS_PER_DAY = 1000
CALLS_AT_ONCE = 10  # by the assistants of one user
RECENT_ORDERS = 20
SEARCH_LIMIT = 10


class ClerkTokens:
    """Asks Clerk whether an access token is valid, and for whom.

    Only tokens issued for our own address pass (`aud`, RFC 8707): one given to another application
    of the same Clerk instance must not open the portfolios.
    """

    def __init__(self, secret_key: str | None, resource: str) -> None:
        self.secret_key = secret_key
        self.resource = resource.rstrip("/")
        self._known: dict[str, tuple[float, AccessToken]] = {}

    async def verify_token(self, token: str) -> AccessToken | None:
        if not self.secret_key:
            return None
        key = hashlib.sha256(token.encode()).hexdigest()  # the token itself is never kept
        now = time.monotonic()
        self._known = {k: v for k, v in self._known.items() if v[0] > now}
        if key in self._known:
            return self._known[key][1]
        if not limits.token_checks.take():
            log.warning("Too many access tokens to check")
            return None
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                res = await client.post(
                    VERIFY_URL,
                    json={"access_token": token},
                    headers={"Authorization": f"Bearer {self.secret_key}"},
                )
        except httpx.HTTPError as exc:
            log.warning("Clerk could not check an access token: %s", type(exc).__name__)
            return None
        access = self.read(res.json()) if res.status_code == 200 else None
        if access:
            self._known[key] = (now + TOKEN_CACHE, access)
        return access

    def read(self, data: dict[str, Any]) -> AccessToken | None:
        """Clerk's answer; None unless the token is in force, for a user, and for this server."""
        if data.get("revoked") is not False or data.get("expired") is not False:
            return None
        subject = data.get("subject") or ""
        audiences = [a.rstrip("/") for a in data.get("aud") or []]
        if not subject.startswith("user_") or self.resource not in audiences:
            return None
        return AccessToken(
            token="",  # not needed past this point
            client_id=data.get("client_id") or "",
            scopes=data.get("scopes") or [],
            resource=self.resource,
            subject=subject,
        )


limit = CallLimit(CALLS_PER_MINUTE, CALLS_PER_DAY)
_running: Counter[str] = Counter()  # calls being answered, by user
_running_lock = threading.Lock()


@contextmanager
def _one_of_a_few(user_id: str) -> Iterator[None]:
    with _running_lock:
        if _running[user_id] >= CALLS_AT_ONCE:
            raise ToolError(f"At most {CALLS_AT_ONCE} calls at once: wait for the answers to the others")
        _running[user_id] += 1
    try:
        yield
    finally:
        with _running_lock:
            _running[user_id] -= 1
            if not _running[user_id]:
                del _running[user_id]


@contextmanager
def _call() -> Iterator[tuple[Session, Settings, str]]:
    """One tool call: who is asking, within their limit, with refusals worded for the assistant."""
    token = get_access_token()
    if token is None or not token.subject or is_deleted(token.subject):
        raise ToolError("Sign in to TradeHelper first")
    if seconds := limit.wait(token.subject):
        raise ToolError(f"Too many calls: try again in {seconds} s")
    with _one_of_a_few(token.subject), contextmanager(get_session)() as session:
        try:
            yield session, get_settings(), token.subject
        except ToolError:
            raise
        except trading.OrderError as exc:
            raise ToolError(str(exc)) from None
        except HTTPException as exc:  # unknown symbol, data source down (routers/deps.py)
            raise ToolError(exc.detail["message"] if isinstance(exc.detail, dict) else str(exc.detail)) from None
        except Exception:  # its words would show the assistant how the database is made
            log.exception("An assistant's call failed")
            raise ToolError("TradeHelper could not do that: check the values, or try again later") from None


def open_portfolio(session: Session, user_id: str, portfolio_id: int) -> Portfolio:
    """The user's portfolio, if they opened it to their assistants."""
    found = session.scalar(
        select(Portfolio).where(Portfolio.id == portfolio_id, Portfolio.user_id == user_id, Portfolio.mcp)
    )
    if found is None:
        raise trading.OrderError(
            "no_portfolio",
            "No portfolio with this id is open to you: list_portfolios gives those that are. The user opens "
            "one with the “Open to MCP” box of the TradeHelper simulator.",
        )
    return found


def _number(value: Decimal | None) -> float | None:
    return float(value) if value is not None else None


def _order(order: Order) -> dict[str, Any]:
    """An order without its empty fields. Prices in the instrument's currency, amounts in EUR."""
    out = {
        "order_id": order.id,
        "symbol": order.symbol,
        "side": order.side,
        "type": order.type,
        "quantity": float(order.quantity),
        "price": _number(order.price),
        "stop_loss": _number(order.stop_loss),
        "take_profit": _number(order.take_profit),
        "status": order.status,
        "placed_on": order.placed_on.isoformat(),
        "filled_on": order.filled_on.isoformat() if order.filled_on else None,
        "fill_price": _number(order.fill_price),
        "fill_amount_eur": _number(order.fill_amount),
        "fee_eur": _number(order.fee),
        "note": order.note,
        "rejection": order.reason,
    }
    return {k: v for k, v in out.items() if v is not None}


READ = ToolAnnotations(read_only_hint=True, open_world_hint=False)
WRITE = ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=False, open_world_hint=False)

settings = get_settings()

server = MCPServer(
    name="TradeHelper",
    title="TradeHelper simulator",
    website_url=settings.site_url,
    instructions=(
        "Paper trading with fictitious money at real, delayed market prices (stocks, ETFs, cryptocurrencies). "
        "You only see the portfolios the user opened to you. Start with list_portfolios. Orders are never "
        "instant: they fill at a later session, a market order at its opening price. Explain every order in its "
        "note, which the user reads in their trading journal. Nothing here is investment advice."
    ),
    token_verifier=ClerkTokens(settings.clerk_secret_key, settings.mcp_url),
    auth=AuthSettings(
        issuer_url=settings.clerk_issuer,
        resource_server_url=settings.mcp_url,
        # The user's id is all we need: neither their e-mail nor their name is asked for.
        scopes_supported=["openid", "offline_access"],
        validate_token_resource=True,
    ),
)


@server.tool(annotations=READ)
def list_portfolios() -> list[dict[str, Any]]:
    """The simulator portfolios the user opened to you, with their id and cash. Amounts in EUR."""
    with _call() as (session, _, user_id):
        rows = session.scalars(
            select(Portfolio).where(Portfolio.user_id == user_id, Portfolio.mcp).order_by(Portfolio.id)
        )
        return [
            {
                "portfolio_id": p.id,
                "name": p.name or "Main portfolio",
                "initial_cash": float(p.initial_cash),
                "cash": float(p.cash),
                "started_on": p.started_on.isoformat(),
            }
            for p in rows
        ]


POSITION = ("symbol", "name", "quantity", "average_cost", "close", "date", "value", "pnl", "pnl_percent", "weight")


def _position(position: portfolio_service.PositionView) -> dict[str, Any]:
    found = {k: getattr(position, k) for k in POSITION}
    return {k: v.isoformat() if isinstance(v, dt.date) else v for k, v in found.items()}


@server.tool(annotations=READ)
def get_portfolio(portfolio_id: int) -> dict[str, Any]:
    """Value, gain, cash available, positions, pending orders and the last 20 closed orders. Amounts in EUR.

    `available` is the cash left once pending buys and short positions are covered."""
    with _call() as (session, config, user_id):
        open_portfolio(session, user_id, portfolio_id)
        portfolio = portfolio_service.refresh(session, config, user_id, portfolio_id)
        s = portfolio_service.summary(session, portfolio)
        orders = session.scalars(
            select(Order).where(Order.portfolio_id == portfolio_id).order_by(Order.placed_at.desc(), Order.id.desc())
        ).all()
        return {
            "portfolio_id": portfolio.id,
            "name": portfolio.name or "Main portfolio",
            "started_on": portfolio.started_on.isoformat(),
            "initial_cash": float(portfolio.initial_cash),
            **{k: round(float(getattr(s, k)), 2) for k in ("total", "pnl", "pnl_percent", "realized", "fees")},
            "cash": float(s.cash),
            "available": float(s.available),
            "positions_value": round(float(s.positions_value), 2),
            "sp500_percent": s.benchmark_percent,
            "positions": [_position(p) for p in s.positions],
            "pending_orders": [_order(o) for o in orders if o.status == "pending"],
            "recent_orders": [_order(o) for o in orders if o.status != "pending"][:RECENT_ORDERS],
        }


@server.tool(annotations=READ)
def search_instruments(query: Annotated[str, Field(min_length=1, max_length=64)]) -> list[dict[str, Any]]:
    """Find a stock, ETF or cryptocurrency by name or ticker. The symbol is what the other tools expect."""
    with _call() as (session, _, _user):
        found = search(session, Response(), query)
        return [r.model_dump(exclude_none=True) for r in found[:SEARCH_LIMIT]]


@server.tool(annotations=READ)
def get_quote(symbol: Annotated[str, Field(min_length=1, max_length=24)]) -> dict[str, Any]:
    """Latest price of an instrument (delayed up to 15 min): `price` in its currency, `price_eur` in EUR."""
    with _call() as (session, config, _):
        instrument = load_instrument(session, config, symbol)
        q = with_live(session, [instrument], [build_quote(session, instrument, False, False)], False)[0]
        return {
            "symbol": q.symbol,
            "name": q.name,
            "type": q.type,
            "exchange": q.exchange,
            "currency": q.currency,
            "price": q.close_local,
            "price_eur": q.close,
            "change_percent": q.change_percent,
            "date": q.date.isoformat() if q.date else None,
        }


@server.tool(annotations=WRITE)
def place_order(
    portfolio_id: int,
    symbol: Annotated[str, Field(min_length=1, max_length=24)],
    side: Annotated[
        Literal["buy", "sell", "short", "cover"], Field(description="short and cover: stocks only")
    ],
    quantity: Annotated[Decimal, Field(gt=0, description="Whole shares; cryptocurrencies take decimals")],
    note: Annotated[
        str, Field(min_length=10, max_length=280, description="Why this order, for the user's trading journal")
    ],
    type: Annotated[
        Literal["market", "limit", "stop"], Field(description="stop: sells and covers only")
    ] = "market",
    price: Annotated[
        Decimal | None, Field(description="Limit or trigger price, in the instrument's currency; none for market")
    ] = None,
    stop_loss: Annotated[Decimal | None, Field(description="Buys only: sells below this price")] = None,
    take_profit: Annotated[Decimal | None, Field(description="Buys only: sells above this price")] = None,
) -> dict[str, Any]:
    """Place a paper order (fictitious money). It stays pending until a later session fills it."""
    with _call() as (session, config, user_id):
        if len(note.strip()) < 10:
            raise ToolError("Explain the order in its note")
        open_portfolio(session, user_id, portfolio_id)
        instrument = load_instrument(session, config, symbol)
        order = trading.place_order(
            session, user_id, instrument, side, type, quantity, price, note.strip(),
            stop_loss=stop_loss, take_profit=take_profit, portfolio_id=portfolio_id,
        )
        return _order(order)


@server.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=True, open_world_hint=False))
def cancel_order(order_id: int) -> dict[str, Any]:
    """Cancel a pending order of a portfolio opened to you."""
    with _call() as (session, _, user_id):
        reachable = session.scalar(
            select(Order.id)
            .join(Portfolio, Portfolio.id == Order.portfolio_id)
            .where(Order.id == order_id, Portfolio.user_id == user_id, Portfolio.mcp)
        )
        if reachable is None:
            raise trading.OrderError("order_not_found", "Order not found")
        return _order(trading.cancel_order(session, user_id, order_id))


def build_app() -> Starlette:
    """The web side of the server: /mcp and the public description of how to sign in.

    Stateless with plain JSON answers: nothing to lose when Render restarts, nothing kept open."""
    return server.streamable_http_app(
        stateless_http=True,
        json_response=True,
        max_request_body_size=64 * 1024,
        # That protection is for servers on the user's own computer; here every call carries a token.
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )
