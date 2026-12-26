"""One slow part (the database, Yahoo) must not take the rest of the site with it."""

import inspect
from types import SimpleNamespace

from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as BusyError
from starlette.testclient import TestClient

from app.db import get_session
from app.main import app, health
from app.routers import news, webhooks
from app.services import chart


def test_the_health_check_needs_no_free_thread():
    assert inspect.iscoroutinefunction(health)


def test_async_routes_leave_the_database_to_threads():
    for route in (news.stock_news, news.mine, news.check_feed, news.news):
        assert "session" not in inspect.signature(route).parameters
    assert "session.execute" not in inspect.getsource(webhooks.clerk_webhook)


def test_a_busy_database_is_said_so():
    for error in (BusyError("no connection"), OperationalError("select", {}, Exception("secret"))):

        def refused(error=error):
            raise error
            yield

        app.dependency_overrides[get_session] = refused
        try:
            answer = TestClient(app, raise_server_exceptions=False).get("/api/news/stock/AAPL")
        finally:
            app.dependency_overrides.clear()
        assert answer.status_code == 503
        assert answer.json()["detail"]["code"] == "source_unavailable"
        assert "secret" not in answer.text and "s-maxage" not in answer.headers["cache-control"]


def test_the_charts_kept_in_memory_are_limited(monkeypatch):
    monkeypatch.setattr(chart, "MAX_POINTS", 1000)
    monkeypatch.setattr(chart, "_cache", type(chart._cache)())
    for n in range(20):
        chart._keep((f"S{n}", "1D"), None, SimpleNamespace(points=[0] * 300))
    assert [symbol for symbol, _ in chart._cache] == ["S17", "S18", "S19"]


def test_a_trailing_slash_does_not_lead_to_the_servers_own_address():
    answer = TestClient(app).get("/api/market/movers/", follow_redirects=False)
    assert answer.status_code == 404
