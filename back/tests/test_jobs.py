"""The output of the scheduled jobs is public (GitHub Actions): it must name nobody and no stock."""

import logging
import sys
from types import SimpleNamespace

import pytest

from app import jobs
from app.providers.common import ProviderError
from app.services import refresh

SECRET = "SECRET-STOCK"


def _run(monkeypatch, job) -> int:
    monkeypatch.setitem(jobs.JOBS, "daily", job)
    monkeypatch.setattr(sys, "argv", ["app.jobs", "daily"])
    monkeypatch.setattr(jobs, "get_settings", lambda: None)
    monkeypatch.setattr(jobs, "get_session", lambda: iter([SimpleNamespace(close=lambda: None)]))
    return jobs.main()


@pytest.fixture(autouse=True)
def _yfinance_level():
    logger = logging.getLogger("yfinance")
    before = logger.level
    yield
    logger.setLevel(before)


def test_yahoo_errors_are_not_printed(monkeypatch, capsys, caplog):
    def job(_session, _settings):
        logging.getLogger("yfinance").error("No fundamentals data found for symbol: %s", SECRET)
        return {"calendar": "ok"}

    assert _run(monkeypatch, job) == 0
    out = capsys.readouterr()
    assert SECRET not in out.out + out.err + caplog.text


def test_a_crash_tells_where_not_what(monkeypatch, capsys):
    def job(_session, _settings):
        raise ValueError(f"Key (symbol)=({SECRET})")

    assert _run(monkeypatch, job) == 1
    out = capsys.readouterr()
    assert SECRET not in out.out + out.err
    assert "ValueError" in out.out and "test_jobs.py" in out.err


def test_steps_about_users_only_give_the_kind_of_error(monkeypatch):
    def fail(*_args, **_kwargs):
        raise ProviderError(f"Brevo HTTP 400: {SECRET}")

    for owner, name in (
        (refresh.market, "refresh_snapshot"),
        (refresh, "refresh_world"),
        (refresh, "refresh_crypto"),
        (refresh, "refresh_etfs"),
        (refresh.fx, "refresh_all"),
        (refresh.calendar, "refresh"),
        (refresh.trading, "process_all"),
        (refresh.alerts, "notify_all"),
        (refresh, "forget_unused"),
    ):
        monkeypatch.setattr(owner, name, fail)
    session = SimpleNamespace(rollback=lambda: None, scalars=lambda _q: SimpleNamespace(all=list))
    results = refresh.daily_refresh(session, SimpleNamespace(massive_api_key="key"))
    for step in ("calendar", "orders", "alerts", "unused"):
        assert results[step] == "error: ProviderError"
    # The general steps keep their message: it says which source failed.
    assert SECRET in results["world"]
