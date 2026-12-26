"""What one visitor may ask, and what is done when a data source or Clerk is slow (no network)."""

import threading
import time

import httpx
import pytest
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import PlainTextResponse
from starlette.routing import Route
from starlette.testclient import TestClient

from app import auth, limits
from app.providers import massive
from app.providers.common import ProviderError
from app.services import tr_import


async def size(request: Request) -> PlainTextResponse:
    return PlainTextResponse(str(len(await request.body())))


@pytest.fixture
def client():
    app = Starlette(routes=[Route("/{path:path}", size, methods=["GET", "POST"])])
    return TestClient(limits.RequestLimits(app))


def test_too_much_data_is_refused_before_being_read(client):
    assert client.post("/api/accounts", content=b"x" * limits.MAX_BODY).status_code == 200
    assert client.post("/api/accounts", content=b"x" * (limits.MAX_BODY + 1)).status_code == 413
    assert client.post("/api/accounts/1/import/traderepublic", content=b"x" * 2_000_000).status_code == 200


def test_too_much_data_without_an_announced_size_is_stopped(client):
    sent = []

    def pieces():
        for i in range(1000):
            sent.append(i)
            yield b"x" * 10_000

    assert client.post("/api/accounts", content=pieces()).status_code == 413


def test_a_visitor_asking_too_often_waits_and_the_others_do_not(client, monkeypatch):
    monkeypatch.setattr(limits, "VISITOR_PER_MINUTE", 3)
    monkeypatch.setattr(limits.time, "monotonic", lambda: 1000.0)
    ask = lambda ip: client.get("/", headers={"x-forwarded-for": f"{ip}, 10.0.0.1"})  # noqa: E731
    assert [ask("1.1.1.1").status_code for _ in range(4)] == [200, 200, 200, 429]
    refused = ask("1.1.1.1")
    assert refused.headers["retry-after"] == "60"
    assert refused.json()["detail"]["code"] == "too_many_requests"
    assert ask("2.2.2.2").status_code == 200


def test_made_up_visitors_do_not_get_round_the_limit(client, monkeypatch):
    monkeypatch.setattr(limits, "MACHINE_PER_MINUTE", 3)
    monkeypatch.setattr(limits.time, "monotonic", lambda: 1000.0)
    answers = [
        client.get("/", headers={"x-forwarded-for": f"9.9.9.{i}", "cf-connecting-ip": "5.5.5.5"}).status_code
        for i in range(4)
    ]
    assert answers == [200, 200, 200, 429]


def test_budget():
    budget = limits.Budget(2, 60)
    assert [budget.take() for _ in range(3)] == [True, True, False]
    budget.uses[0] -= 61
    assert budget.take()


def test_a_page_never_waits_for_the_slow_us_source():
    limiter = massive._RateLimiter(1, 60)
    limiter.wait(patient=False)
    started = time.monotonic()
    with pytest.raises(ProviderError):
        limiter.wait(patient=False)
    assert time.monotonic() - started < 1


# --- Clerk's keys ---------------------------------------------------------------------------


def keys_from(monkeypatch, answers: list):
    asked = []

    def get(url, **_):
        asked.append(url)
        answer = answers[min(len(asked), len(answers)) - 1]
        if isinstance(answer, Exception):
            raise answer
        return httpx.Response(200, json={"keys": answer}, request=httpx.Request("GET", url))

    monkeypatch.setattr(auth.httpx, "get", get)
    return asked


def a_key() -> dict:
    import json

    from cryptography.hazmat.primitives.asymmetric import rsa
    from jwt.algorithms import RSAAlgorithm

    public = rsa.generate_private_key(public_exponent=65537, key_size=2048).public_key()
    return {**json.loads(RSAAlgorithm.to_jwk(public)), "kid": "k", "use": "sig", "alg": "RS256"}


def test_made_up_sessions_do_not_make_us_ask_clerk_each_time(monkeypatch):
    asked = keys_from(monkeypatch, [[a_key()]])
    keys = auth.SigningKeys()
    for _ in range(20):
        assert len(keys.get("https://clerk.test", unknown=True)) == 1
    assert len(asked) == 1


def test_known_keys_stand_while_clerk_does_not_answer(monkeypatch):
    asked = keys_from(monkeypatch, [[a_key()], httpx.ConnectError("down")])
    keys = auth.SigningKeys()
    first = keys.get("https://clerk.test")
    keys.asked_at -= keys.KEEP + 1
    assert keys.get("https://clerk.test") == first
    assert len(asked) == 2


def test_the_first_visitors_wait_for_the_keys_together(monkeypatch):
    key = a_key()
    asked = keys_from(monkeypatch, [[key]])
    answer = auth.httpx.get
    monkeypatch.setattr(auth.httpx, "get", lambda *a, **k: (time.sleep(0.1), answer(*a, **k))[1])
    keys, found = auth.SigningKeys(), []
    threads = [threading.Thread(target=lambda: found.append(len(keys.get("https://clerk.test")))) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert found == [1] * 8
    assert len(asked) == 1


# --- A broker's file ------------------------------------------------------------------------

HEAD = ",".join(sorted(tr_import.REQUIRED))


def a_file(**cells: str) -> str:
    row = dict.fromkeys(tr_import.REQUIRED, "") | {
        "type": "BUY", "symbol": "US0378331005", "datetime": "2026-01-05T10:00:00Z",
        "shares": "1", "price": "10", "amount": "-10", "transaction_id": "t1",
    } | cells
    return HEAD + "\n" + ",".join(row[c] for c in sorted(tr_import.REQUIRED)) + "\n"


@pytest.mark.parametrize("amount", ["NaN", "-NaN", "Infinity", "1e400", "1000000000000"])
def test_amounts_that_would_spoil_the_account_are_refused(amount):
    with pytest.raises(tr_import.ImportError_) as refused:
        tr_import.parse(a_file(amount=amount))
    assert refused.value.code == "bad_file"


def test_odd_lines_do_not_break_the_import():
    assert len(tr_import.parse(a_file(datetime="2026-01-05T10:00:00")).rows) == 1  # no time zone
    assert tr_import.parse(HEAD + "\nBUY\n").rows == []  # a line cut short
    with pytest.raises(tr_import.ImportError_):
        tr_import.parse(HEAD + "\n" + "x" * 200_000 + "\n")

