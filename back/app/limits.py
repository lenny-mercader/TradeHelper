"""What one visitor, or one request, may ask of the server.

It is a small one (512 MB) in front of a small free database, and Yahoo refuses servers that ask it
too much: without limits, a single visitor could stop the site for everybody. All of it is kept in
memory (one server process) and generous for people: a page asks for about ten things.
"""

import asyncio
import ipaddress
import threading
import time
from collections import Counter, deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from contextvars import ContextVar

from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

# Requests a minute from one visitor, and from one machine whoever it says it asks for: everything
# asked through the site arrives from Vercel's machines, which name the visitor they answer.
VISITOR_PER_MINUTE = 300
MACHINE_PER_MINUTE = 1500
# Answered at the same time: a page asks for about ten things, and the server has 40 threads.
VISITOR_AT_ONCE = 30
# Wrong assistant tokens a minute: each one is a question to Clerk, which limits ours.
WRONG_TOKENS_PER_MINUTE = 20
# Bytes. A broker's export is the only big thing anyone sends (routers/accounts.ImportIn).
MAX_BODY = 256 * 1024
MAX_IMPORT_BODY = 6 * 1024 * 1024
IMPORT_PATH = "/import/traderepublic"

_NO_STORE = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}


# Who the request being answered comes from (see RequestLimits), for the shares below.
_visitor: ContextVar[str] = ContextVar("visitor", default="")


def _who(address: str) -> str:
    """The visitor behind an address. An IPv6 connection owns billions of them: its first half counts."""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address[:64]
    if ip.version == 4:
        return str(ip)
    return str(ip.ipv4_mapped or ipaddress.ip_network((ip, 64), strict=False))


class Budget:
    """At most `most` uses in any `seconds` seconds for the whole server, and `each` for one visitor:
    nobody can use up what is there for everybody."""

    def __init__(self, most: int, seconds: float, each: int | None = None) -> None:
        self.most, self.seconds, self.each = most, seconds, each
        self.uses: deque[float] = deque()
        self.shares: dict[str, deque[float]] = {}
        self.lock = threading.Lock()

    def _recent(self, uses: deque[float], now: float) -> int:
        while uses and now - uses[0] >= self.seconds:
            uses.popleft()
        return len(uses)

    def take(self) -> bool:
        now, visitor = time.monotonic(), _visitor.get()
        with self.lock:
            if len(self.shares) > 5000:
                self.shares = {v: uses for v, uses in self.shares.items() if self._recent(uses, now)}
            share = self.shares.setdefault(visitor, deque())
            if self.each and self._recent(share, now) >= self.each:
                return False
            if self._recent(self.uses, now) >= self.most:
                return False
            self.uses.append(now)
            share.append(now)
            return True

    def give_back(self) -> None:
        """The last use came to nothing: it still counts for the visitor, no longer for the others."""
        with self.lock:
            if self.uses:
                self.uses.pop()


# Stocks opened for the first time: each one stores 5 years of prices (~160 kB), then costs the
# daily job a call. refresh.forget_unused clears the ones nobody follows.
new_stocks = Budget(600, 86_400, each=100)
# Searches passed on to Yahoo; past that, the site's own catalogue still answers.
remote_searches = Budget(120, 60, each=40)
# Assistants' tokens that Clerk is asked about. Many sent at once would all leave before the first
# answer, which is what WRONG_TOKENS_PER_MINUTE counts.
token_checks = Budget(60, 10, each=20)


class CallLimit:
    """At most so many calls per user, per minute and per day (in memory: one server instance)."""

    def __init__(self, per_minute: int, per_day: int) -> None:
        self.windows = ((60, per_minute), (86400, per_day))
        self._calls: dict[str, deque[float]] = {}
        self._lock = threading.Lock()  # called from several threads

    def wait(self, user_id: str, now: float | None = None) -> int:
        """Counts a call and returns 0, or refuses it and returns the seconds to wait."""
        now = time.monotonic() if now is None else now
        with self._lock:
            calls = self._calls.setdefault(user_id, deque(maxlen=self.windows[-1][1]))
            for seconds, most in self.windows:
                if len(calls) >= most and now - calls[-most] < seconds:
                    return max(1, round(seconds - (now - calls[-most])))
            calls.append(now)
            return 0


# Feeds a user adds or tries: the server downloads each one, wherever it is.
added_feeds = CallLimit(30, 500)
# Files a user imports, and the securities they have us look up on Yahoo.
imports = CallLimit(5, 50)
import_lookups = CallLimit(200, 600)


class Turns:
    """At most `each` calculations at once for one user, `most` for everybody. The others wait for
    their turn up to `wait` seconds, without holding a thread meanwhile."""

    def __init__(self, most: int, each: int, wait: float) -> None:
        self.each, self.wait = each, wait
        self.everybody = asyncio.Semaphore(most)
        self.lanes: dict[str, asyncio.Semaphore] = {}
        self.asking: Counter[str] = Counter()

    @asynccontextmanager
    async def _through(self, lane: asyncio.Semaphore) -> AsyncIterator[None]:
        try:
            await asyncio.wait_for(lane.acquire(), self.wait)
        except TimeoutError:
            detail = {"code": "too_many_requests", "params": {}, "message": "Too many requests: wait a minute"}
            raise HTTPException(429, detail, {"Retry-After": "10"}) from None
        try:
            yield
        finally:
            lane.release()

    @asynccontextmanager
    async def turn(self, user_id: str) -> AsyncIterator[None]:
        lane = self.lanes.setdefault(user_id, asyncio.Semaphore(self.each))
        self.asking[user_id] += 1
        try:
            # Their own first: someone who asks for a lot waits behind themself, not in front of the others.
            async with self._through(lane), self._through(self.everybody):
                yield
        finally:
            self.asking[user_id] -= 1
            if not self.asking[user_id]:
                del self.asking[user_id], self.lanes[user_id]


# A portfolio rebuilt from all its trades: tens of megabytes when it is full, on a server of 512.
portfolio_turns = Turns(8, each=3, wait=20)


class RequestLimits:
    """ASGI middleware: how often someone may ask, and how much they may send."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.minute = 0
        self.counts: Counter[str] = Counter()
        self.active: Counter[str] = Counter()  # requests being answered, by visitor

    def _from(self, scope: Scope) -> tuple[str, str]:
        """The visitor, and the machine that brings the request."""
        headers = dict(scope["headers"])
        peer = scope["client"][0] if scope.get("client") else ""
        # Render's own network writes this one: it cannot be made up, unlike the visitor below.
        machine = _who(headers.get(b"cf-connecting-ip", b"").decode("latin-1").strip() or peer)
        visitor = headers.get(b"x-forwarded-for", b"").decode("latin-1").split(",")[0].strip()
        return _who(visitor) if visitor else machine, machine

    def _too_many(self, visitor: str, machine: str, assistant: bool) -> bool:
        minute = int(time.monotonic() // 60)
        if minute != self.minute:
            self.minute, self.counts = minute, Counter()
        self.counts[f"visitor {visitor}"] += 1
        if (
            self.counts[f"visitor {visitor}"] > VISITOR_PER_MINUTE
            or (assistant and self.counts[f"token {visitor}"] >= WRONG_TOKENS_PER_MINUTE)
            or (not assistant and self.active[visitor] >= VISITOR_AT_ONCE)
        ):
            return True  # not counted for the machine: Vercel's bring everybody else too
        self.counts[f"machine {machine}"] += 1
        return self.counts[f"machine {machine}"] > MACHINE_PER_MINUTE

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        visitor, machine = self._from(scope)
        assistant = scope["path"] == "/mcp"
        if self._too_many(visitor, machine, assistant):
            detail = {"code": "too_many_requests", "params": {}, "message": "Too many requests: wait a minute"}
            refusal = JSONResponse({"detail": detail}, 429, {**_NO_STORE, "Retry-After": "60"})
            return await refusal(scope, receive, send)

        most = MAX_IMPORT_BODY if scope["path"].endswith(IMPORT_PATH) else MAX_BODY
        announced = dict(scope["headers"]).get(b"content-length", b"0")
        if not announced.isdigit() or int(announced) > most:
            return await JSONResponse({"detail": "Too much data"}, 413, _NO_STORE)(scope, receive, send)

        received = 0

        async def counted() -> Message:
            # Sent in pieces, without announcing a size: stopped as soon as it is too much.
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > most:
                raise HTTPException(413, "Too much data")
            return message

        signed = b"authorization" in dict(scope["headers"])

        async def watched(message: Message) -> None:
            if assistant and signed and message.get("status") == 401:
                self.counts[f"token {visitor}"] += 1
            await send(message)

        asking = _visitor.set(visitor)
        self.active[visitor] += 1
        try:
            await self.app(scope, counted, watched)
        finally:
            self.active[visitor] -= 1
            if not self.active[visitor]:
                del self.active[visitor]
            _visitor.reset(asking)
