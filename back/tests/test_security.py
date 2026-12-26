"""Who may call what: every route is either on the public list below, or refuses visitors."""

import re

import pytest
from starlette.testclient import TestClient

from app.auth import optional_user, require_user
from app.main import app

# Market data, the same for everyone. A new route that is not listed here must need a session.
PUBLIC = {
    "/api/catalog",
    "/api/catalog/crypto",
    "/api/catalog/etf",
    "/api/catalog/etf/exchanges",
    "/api/catalog/facets",
    "/api/compare",
    "/api/compare/figures",
    "/api/health",
    "/api/instruments/{symbol}",
    "/api/instruments/{symbol}/chart",
    "/api/instruments/{symbol}/history",
    "/api/instruments/{symbol}/live",
    "/api/instruments/{symbol}/profile",
    "/api/market/fx",
    "/api/market/heatmap",
    "/api/market/macro",
    "/api/market/movers",
    "/api/market/structure",
    "/api/news",
    "/api/news/catalog",
    "/api/news/stock/{symbol}",
    "/api/performance",
    "/api/search",
    "/api/webhooks/clerk",  # signed by Clerk
}
PRIVATE = [
    (method, path)
    for path, methods in app.openapi()["paths"].items()
    if path not in PUBLIC
    for method in methods
]

client = TestClient(app)


def test_there_are_private_routes():
    assert len(PRIVATE) > 30


@pytest.mark.parametrize(("method", "path"), PRIVATE)
def test_a_visitor_is_refused(method, path):
    answer = client.request(method, re.sub(r"\{\w+\}", "1", path))
    assert answer.status_code == 401
    assert answer.headers["cache-control"] == "private, no-store"


@pytest.mark.parametrize("token", ["", "a.b.c", "oat_x", "ak_x", "mt_x", "eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1In0."])
def test_a_made_up_session_is_refused(token):
    assert client.get("/api/portfolios", headers={"Authorization": f"Bearer {token}"}).status_code == 401
    assert client.get("/api/portfolios", headers={"Cookie": f"__session={token}"}).status_code == 401


def test_impossible_values_are_refused_without_a_server_error():
    app.dependency_overrides[require_user] = lambda: "user_test"
    try:
        answer = client.post("/api/watchlist/%25/favorite")
    finally:
        app.dependency_overrides.pop(require_user)
    assert (answer.status_code, answer.json()) == (422, {"detail": "Invalid value"})


def test_what_everybody_shares_never_depends_on_who_asks():
    """A route whose answers Vercel's network keeps must not know the user at all."""
    import inspect

    from app.routers import (
        calendar, catalog, compare, instruments, market, news, performance, search,
    )

    def everything(dependant):
        for d in dependant.dependencies:
            yield d.call
            yield from everything(d)

    shared = 0
    for module in (calendar, catalog, compare, instruments, market, news, performance, search):
        for route in module.router.routes:
            asks = set(everything(route.dependant))
            names = {getattr(call, "__qualname__", "") for call in asks}
            if "cache_for.<locals>.set_header" in names or "shared_cache" in inspect.getsource(route.endpoint):
                shared += 1
                assert optional_user not in asks, route.path
    assert shared > 15


def test_two_requests_at_once_get_an_answer_not_a_server_error():
    """The database refuses the second one (same file imported twice, account just deleted)."""
    from sqlalchemy.exc import IntegrityError

    from app.db import get_session

    def refused():
        raise IntegrityError("insert", {}, Exception("secret detail"))
        yield

    app.dependency_overrides[require_user] = lambda: "user_test"
    app.dependency_overrides[get_session] = refused
    try:
        answer = client.get("/api/accounts")
    finally:
        app.dependency_overrides.clear()
    assert answer.status_code == 409
    assert "secret" not in answer.text
