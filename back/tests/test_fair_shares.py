"""One visitor, one user or one broken row must not deprive the others of the site."""

import asyncio
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app import auth, limits, mcp_server
from app.routers import accounts, webhooks
from app.services import trading


async def _answer(status: int = 200, slow: asyncio.Event | None = None):
    async def app(scope, receive, send):
        if slow:
            await slow.wait()
        await send({"type": "http.response.start", "status": status, "headers": []})
        await send({"type": "http.response.body", "body": b""})

    return app


async def _ask(limiter, visitor: str, machine: str = "76.76.21.1", path: str = "/api/x", token: bool = False) -> int:
    sent = []

    async def send(message):
        sent.append(message)

    async def receive():
        return {"type": "http.request", "body": b""}

    headers = [(b"cf-connecting-ip", machine.encode()), (b"x-forwarded-for", visitor.encode())]
    if token:
        headers.append((b"authorization", b"Bearer made-up"))
    await limiter({"type": "http", "path": path, "client": ("10.0.0.1", 1), "headers": headers}, receive, send)
    return sent[0]["status"]


@pytest.fixture(autouse=True)
def _still_clock(monkeypatch):
    monkeypatch.setattr(limits.time, "monotonic", lambda: 1000.0)


def test_a_refused_visitor_does_not_use_up_the_share_of_the_others():
    async def go():
        limiter = limits.RequestLimits(await _answer())
        for _ in range(limits.MACHINE_PER_MINUTE + 100):
            await _ask(limiter, "1.1.1.1")
        return await _ask(limiter, "1.1.1.1"), await _ask(limiter, "2.2.2.2")

    assert asyncio.run(go()) == (429, 200)


def test_one_ipv6_connection_is_one_visitor():
    assert limits._who("2001:db8:1:2::1") == limits._who("2001:db8:1:2:ffff::9") != limits._who("2001:db8:1:3::1")
    assert limits._who("::ffff:1.2.3.4") == limits._who("1.2.3.4") == "1.2.3.4"
    assert limits._who("anything " * 50) == ("anything " * 50)[:64]


def test_a_visitor_cannot_hold_every_thread():
    async def go():
        done = asyncio.Event()
        limiter = limits.RequestLimits(await _answer(slow=done))
        waiting = [asyncio.create_task(_ask(limiter, "1.1.1.1")) for _ in range(limits.VISITOR_AT_ONCE)]
        await asyncio.sleep(0)
        refused = await _ask(limiter, "1.1.1.1")
        other = asyncio.create_task(_ask(limiter, "2.2.2.2"))
        await asyncio.sleep(0)
        done.set()
        first = await asyncio.gather(*waiting)
        return refused, await other, set(first), await _ask(limiter, "1.1.1.1"), limiter.active

    refused, other, first, later, active = asyncio.run(go())
    assert (refused, other, first, later) == (429, 200, {200}, 200)
    assert not active


def test_wrong_assistant_tokens_stop_being_checked():
    async def go():
        limiter = limits.RequestLimits(await _answer(401))
        wrong = [await _ask(limiter, "1.1.1.1", path="/mcp", token=True) for _ in range(30)]
        without = [await _ask(limiter, "3.3.3.3", path="/mcp") for _ in range(30)]
        return wrong, without, await _ask(limiter, "2.2.2.2", path="/mcp", token=True)

    wrong, without, other = asyncio.run(go())
    assert wrong.count(401) == limits.WRONG_TOKENS_PER_MINUTE and wrong[-1] == 429
    assert set(without) == {401} and other == 401  # asking how to sign in is not a wrong token


def test_a_budget_is_shared_out():
    budget = limits.Budget(5, 60, each=3)

    def as_visitor(name: str, times: int) -> list[bool]:
        token = limits._visitor.set(name)
        try:
            return [budget.take() for _ in range(times)]
        finally:
            limits._visitor.reset(token)

    assert as_visitor("a", 4) == [True, True, True, False]
    for _ in range(3):
        budget.give_back()  # made-up stocks: nothing was stored
    assert as_visitor("a", 1) == [False]
    assert as_visitor("b", 3) == [True, True, True]


def test_one_broken_portfolio_does_not_stop_the_orders_of_the_others(monkeypatch):
    done = []

    def process(_session, user_id, portfolio_id):
        if portfolio_id == 1:
            raise ValueError("odd data")
        done.append(portfolio_id)
        return 1, 0

    monkeypatch.setattr(trading, "process_portfolio", process)
    session = SimpleNamespace(
        execute=lambda _q: SimpleNamespace(all=lambda: [("a", 1), ("b", 2), ("c", 3)]), rollback=lambda: None
    )
    result = trading.process_all(session)
    assert done == [2, 3]
    assert result == "error: 1 failed out of 3 portfolios, 2 filled, 0 rejected"


def test_a_deleted_user_is_signed_out_at_once(monkeypatch):
    monkeypatch.setattr(auth, "_deleted", {})
    monkeypatch.setattr(auth.signing_keys, "get", lambda *_a, **_k: ["key"])
    monkeypatch.setattr(
        auth, "_session", lambda *_a: SimpleNamespace(is_signed_in=True, reason=None, payload={"sub": "user_x"})
    )
    request = SimpleNamespace(headers={"authorization": "Bearer x"})
    settings = SimpleNamespace(clerk_secret_key="k", clerk_issuer="https://x")
    assert auth.optional_user(request, settings) == "user_x"

    session = SimpleNamespace(execute=lambda _q: SimpleNamespace(rowcount=0), commit=lambda: None)
    webhooks._erase(session, "user_x")
    assert auth.optional_user(request, settings) is None
    monkeypatch.setattr(mcp_server, "get_access_token", lambda: SimpleNamespace(subject="user_x"))
    with pytest.raises(mcp_server.ToolError), mcp_server._call():
        pass


@pytest.mark.parametrize(("status", "kept"), [("verified", "new@example.com"), ("unverified", None)])
def test_alerts_follow_the_accounts_address(status, kept):
    asked = []
    session = SimpleNamespace(execute=asked.append, commit=lambda: None)
    data = {
        "primary_email_address_id": "b",
        "email_addresses": [
            {"id": "a", "email_address": "old@example.com", "verification": {"status": "verified"}},
            {"id": "b", "email_address": "new@example.com", "verification": {"status": status}},
        ],
    }
    webhooks._follow_address(session, "user_x", data)
    compiled = asked[0].compile()
    assert compiled.params["alert_email"] == kept
    assert "alert_email IS NOT NULL" in str(compiled)  # those who turned the e-mails off stay off


def test_imports_run_one_at_a_time():
    with accounts._one_import("a"):
        with pytest.raises(HTTPException) as again, accounts._one_import("a"):
            pass
        with accounts._one_import("b"), pytest.raises(HTTPException), accounts._one_import("c"):
            pass
    assert again.value.status_code == 429
    with accounts._one_import("a"):
        pass
    assert not accounts._importing
