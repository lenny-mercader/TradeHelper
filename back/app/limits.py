"""What one visitor, or one request, may ask of the server.

It is a small one (512 MB) in front of a small free database, and Yahoo refuses servers that ask it
too much: without limits, a single visitor could stop the site for everybody. All of it is kept in
memory (one server process) and generous for people: a page asks for about ten things.
"""

import threading
import time
from collections import Counter, deque

from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

# Requests a minute from one visitor, and from one machine whoever it says it asks for: everything
# asked through the site arrives from Vercel's machines, which name the visitor they answer.
VISITOR_PER_MINUTE = 300
MACHINE_PER_MINUTE = 1500
# Bytes. A broker's export is the only big thing anyone sends (routers/accounts.ImportIn).
MAX_BODY = 256 * 1024
MAX_IMPORT_BODY = 6 * 1024 * 1024
IMPORT_PATH = "/import/traderepublic"

_NO_STORE = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}


class Budget:
    """At most `most` uses in any `seconds` seconds, for the whole server."""

    def __init__(self, most: int, seconds: float) -> None:
        self.most, self.seconds = most, seconds
        self.uses: deque[float] = deque()
        self.lock = threading.Lock()

    def take(self) -> bool:
        now = time.monotonic()
        with self.lock:
            while self.uses and now - self.uses[0] >= self.seconds:
                self.uses.popleft()
            if len(self.uses) >= self.most:
                return False
            self.uses.append(now)
            return True


# Stocks opened for the first time: each one stores 5 years of prices (~160 kB), then costs the
# daily job a call. refresh.forget_unused clears the ones nobody follows.
new_stocks = Budget(300, 86_400)
# Searches passed on to Yahoo; past that, the site's own catalogue still answers.
remote_searches = Budget(120, 60)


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


class RequestLimits:
    """ASGI middleware: how often someone may ask, and how much they may send."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.minute = 0
        self.counts: Counter[str] = Counter()

    def _too_many(self, scope: Scope) -> bool:
        minute = int(time.monotonic() // 60)
        if minute != self.minute:
            self.minute, self.counts = minute, Counter()
        headers = dict(scope["headers"])
        peer = scope["client"][0] if scope.get("client") else ""
        # Render's own network writes this one: it cannot be made up, unlike the visitor below.
        machine = headers.get(b"cf-connecting-ip", b"").decode("latin-1") or peer
        visitor = headers.get(b"x-forwarded-for", b"").decode("latin-1").split(",")[0].strip()[:64] or machine
        self.counts[f"machine {machine}"] += 1
        self.counts[f"visitor {visitor}"] += 1
        return (
            self.counts[f"visitor {visitor}"] > VISITOR_PER_MINUTE
            or self.counts[f"machine {machine}"] > MACHINE_PER_MINUTE
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        if self._too_many(scope):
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

        await self.app(scope, counted, send)
