import asyncio
import datetime as dt
from types import SimpleNamespace

import pytest

from starlette.datastructures import Headers

from app import auth
from app.mcp_server import CallLimit, ClerkTokens, server, settings

HERE = "https://example.com/mcp"
VALID = {
    "client_id": "client_1",
    "subject": "user_1",
    "scopes": ["openid"],
    "aud": [HERE],
    "revoked": False,
    "expired": False,
}


def read(**changes):
    return ClerkTokens("key", HERE).read({**VALID, **changes})


def test_a_token_in_force_names_its_user():
    access = read()
    assert access.subject == "user_1"
    assert access.token == ""  # not kept


@pytest.mark.parametrize(
    "changes",
    [
        {"revoked": True},
        {"expired": True},
        {"revoked": None},
        {"aud": ["https://other.example/mcp"]},  # given to another application
        {"aud": None},
        {"subject": "mch_1"},  # a machine, not a user
        {"subject": None},
    ],
)
def test_other_tokens_are_refused(changes):
    assert read(**changes) is None


def test_an_inactive_token_is_refused():
    assert ClerkTokens("key", HERE).read({"active": False}) is None


def test_calls_are_limited_per_user():
    limit = CallLimit(per_minute=2, per_day=3)
    assert limit.wait("a", now=0) == 0
    assert limit.wait("a", now=10) == 0
    assert limit.wait("a", now=20) == 40  # the first one leaves the minute at 60
    assert limit.wait("b", now=20) == 0
    assert limit.wait("a", now=61) == 0
    assert limit.wait("a", now=200) > 80_000  # the day's three are used


def test_the_site_refuses_an_assistants_token(monkeypatch):
    seen = {}

    def never(token, options):
        seen["checked"] = True
        return {"sub": "user_1"}

    monkeypatch.setattr("clerk_backend_api.security.authenticaterequest.verify_token", never)
    monkeypatch.setattr(auth.signing_keys, "get", lambda *_, **__: ["a key"])
    config = SimpleNamespace(
        clerk_secret_key="sk_test_x", clerk_issuer="x", authorized_parties=["https://example.com"]
    )
    ask = lambda token: auth.optional_user(
        SimpleNamespace(headers=Headers({"Authorization": f"Bearer {token}"})), config
    )
    assert ask("oat_123") is None
    assert ask("ak_123") is None
    assert not seen
    assert ask("session") == "user_1"


def test_the_tools_stay_within_the_simulator():
    tools = {tool.name: tool for tool in asyncio.run(server.list_tools())}
    assert set(tools) == {
        "list_portfolios", "get_portfolio", "search_instruments", "get_quote", "place_order", "cancel_order",
    }
    assert "note" in tools["place_order"].input_schema["required"]
    assert settings.mcp_url.endswith("/mcp")


def test_a_held_position_can_be_shown():
    from dataclasses import fields

    from app import mcp_server
    from app.services.portfolio import PositionView

    values = {f.name: None for f in fields(PositionView)} | {"symbol": "AAPL", "date": dt.date(2026, 12, 24)}
    shown = mcp_server._position(PositionView(**values))
    assert (shown["symbol"], shown["date"]) == ("AAPL", "2026-12-24")
    assert set(shown) == set(mcp_server.POSITION)
