"""An account filled to its limits, or a file made to hurt, must not stop the site for the others."""

import asyncio
import datetime as dt
import time
from decimal import Decimal, Overflow
from types import SimpleNamespace

import pytest
from starlette.exceptions import HTTPException

from app import limits, mcp_server
from app.main import app
from app.providers import yahoo
from app.routers import accounts, deps
from app.routers import portfolio as portfolio_routes
from app.services import instruments, portfolio, real, risk, tr_import, trading
from tests.test_tr_import import HEADER, line

DAY = dt.date(2026, 1, 1)


def _file(*rows: tuple[str, str, str]) -> str:
    """Buys of one share: (date, ISIN, description)."""
    return HEADER + "".join(
        line(at, "TRADING", "BUY", "STOCK", f"Name {isin}", isin, "1", "10", "-10", "", "", text, f"t{i}")
        for i, (at, isin, text) in enumerate(rows)
    )


# --- The imported file -------------------------------------------------------------------------


@pytest.mark.parametrize("text", ["A " * 60_000, "A" + " " * 120_000, "A " + ", " * 60_000])
def test_a_crafted_description_is_read_at_once(text):
    start = time.perf_counter()
    rows = tr_import.parse(_file(*[("2026-01-14T19:37:14Z", "A", text)] * 5)).rows
    assert time.perf_counter() - start < 2
    assert rows[0].name == "Name A"


@pytest.mark.parametrize("at", ["0001-01-01T00:00:00+05:00", "1969-12-31T00:00:00Z", "9999-12-31T23:59:59-05:00"])
def test_a_date_that_could_not_be_read_back_is_refused(at):
    with pytest.raises(tr_import.ImportError_) as refused:
        tr_import.parse(_file((at, "US0231351067", "")))
    assert refused.value.code == "bad_file"


class FakeSession:
    def __init__(self):
        self.added = []

    def scalars(self, _query):
        return []

    def add(self, trade):
        self.added.append(trade)


@pytest.fixture
def importing(monkeypatch):
    """Imports a file of 5 securities, and gives the trades kept, the result, and the searches made."""
    asked = []

    def search(text, _count):
        asked.append(text)
        return [{"symbol": f"{text}.PA"}]

    monkeypatch.setattr(yahoo, "search", search)
    monkeypatch.setattr(real, "room", lambda *_a: 100)
    monkeypatch.setattr(instruments, "ensure_loaded", lambda *_a, **_k: None)
    monkeypatch.setattr(limits, "import_lookups", limits.CallLimit(200, 600))

    def run():
        session = FakeSession()
        text = _file(*[("2026-01-14T19:37:14Z", f"FR000000000{i}", "") for i in range(5)])
        result = real.import_trade_republic(session, None, "user_x", SimpleNamespace(id=1), text)
        return session.added, result, asked

    return run


def test_an_import_keeps_everything_within_the_limits(importing):
    added, result, asked = importing()
    assert (len(added), result.imported, result.unresolved, len(asked)) == (5, 5, [], 5)


def test_an_import_stops_at_the_most_securities(importing, monkeypatch):
    monkeypatch.setattr(real, "MAX_SYMBOLS", 2)
    added, result, _ = importing()
    assert len(added) == 2 and len(result.unresolved) == 3


def test_a_user_cannot_have_yahoo_asked_without_end(importing, monkeypatch):
    monkeypatch.setattr(limits, "import_lookups", limits.CallLimit(3, 3))
    _, result, asked = importing()
    assert len(asked) == 3 and result.imported == 3 and len(result.unresolved) == 2


# --- Trades typed in ---------------------------------------------------------------------------


def _add(day: dt.date, symbol: str = "KO"):
    instrument = SimpleNamespace(symbol=symbol, currency="EUR")
    return real.add_trade(
        FakeSession(), "user_x", SimpleNamespace(id=1), instrument, "buy", day,
        Decimal(1), Decimal(10), None, Decimal(0), Decimal(0), None,
    )


def test_a_trade_needs_a_possible_date_and_room_for_its_stock(monkeypatch):
    monkeypatch.setattr(real, "room", lambda *_a: 100)
    monkeypatch.setattr(real, "traded", lambda *_a: {f"S{i}" for i in range(real.MAX_SYMBOLS)})
    with pytest.raises(real.TradeError) as old:
        _add(dt.date(1, 1, 1))
    with pytest.raises(real.TradeError) as many:
        _add(DAY)
    assert (old.value.code, many.value.code) == ("date_too_old", "too_many_symbols")
    assert _add(DAY, "S1").symbol == "S1"  # one they already have


def test_a_number_beyond_all_others_is_an_impossible_value():
    assert app.exception_handlers[Overflow] is app.exception_handlers[instruments.InvalidSymbolError]


# --- The calculations --------------------------------------------------------------------------


def test_the_curve_of_thousands_of_orders_follows_the_book(monkeypatch):
    days = [DAY + dt.timedelta(days=i) for i in range(250)]
    fills = [
        trading.Fill("KO", "sell" if i % 4 == 3 else "buy", Decimal(1), Decimal(10 + i % 7), days[i // 20], fee=Decimal(1))
        for i in range(5000)
    ]
    closes = {day: 10.0 + i % 5 for i, day in enumerate(days)}

    class Prices:
        def __init__(self, *_a, **_k):
            self.dates = days

        def at(self, day):
            return closes[day]

    monkeypatch.setattr(trading, "fills", lambda *_a: fills)
    monkeypatch.setattr(portfolio, "_Prices", Prices)
    monkeypatch.setattr(portfolio, "_live", lambda *_a: {})
    session = SimpleNamespace(scalars=lambda _q: [SimpleNamespace(symbol="KO"), SimpleNamespace(symbol="SPY")])
    account = SimpleNamespace(id=1, started_on=DAY, initial_cash=Decimal(10_000))

    start = time.perf_counter()
    curve = portfolio.history(session, account)
    assert time.perf_counter() - start < 2
    for i in (0, 100, 249):
        book = trading.build_book(fills[: 20 * (i + 1)])
        held = float(book.positions["KO"].quantity) * closes[days[i]]
        assert curve.values[i] == pytest.approx(10_000 + float(book.cash_flow) + held)


def test_only_the_largest_positions_are_compared_two_by_two(monkeypatch):
    compared = []
    monkeypatch.setattr(risk.statistics, "correlation", lambda a, b: compared.append(1) or 0.5)
    closes = [(DAY + dt.timedelta(days=i), 100.0 + i % 3) for i in range(100)]
    weights = {f"S{i:03}": (i + 1) / 20_100 for i in range(200)}
    found = risk.compute(weights, dict.fromkeys(weights, closes), closes)
    assert len(compared) == risk.MAX_PAIRED * (risk.MAX_PAIRED - 1) / 2
    assert found.pairs[0].a == "S160"  # the 40 largest: S160 to S199


# --- One's turn --------------------------------------------------------------------------------


def test_someone_who_asks_for_a_lot_waits_behind_themself():
    async def go():
        turns = limits.Turns(4, each=2, wait=5)
        now, most, done = 0, 0, []

        async def work(user: str) -> None:
            nonlocal now, most
            async with turns.turn(user):
                now += 1
                most = max(most, now)
                await asyncio.sleep(0.01)
                now -= 1
                done.append(user)

        await asyncio.gather(*(work("a") for _ in range(20)), work("b"))
        return most, done.index("b"), len(done), turns

    most, place, done, turns = asyncio.run(go())
    assert most == 3 and place < 4 and done == 21  # two for "a", and "b" straight away
    assert not turns.lanes and not turns.asking


def test_a_turn_that_does_not_come_is_refused_and_given_back():
    async def go():
        turns = limits.Turns(1, each=1, wait=0.02)
        async with turns.turn("a"):
            for user in ("a", "b"):
                with pytest.raises(HTTPException) as refused:
                    async with turns.turn(user):
                        pass
                assert refused.value.status_code == 429
        async with turns.turn("b"):
            return list(turns.lanes)

    assert asyncio.run(go()) == ["b"]


def test_the_routes_that_read_every_trade_wait_for_their_turn():
    def waits(router, path):
        route = next(r for r in router.routes if r.path == path and "GET" in r.methods)
        return any(d.call is deps._own_turn for d in route.dependant.dependencies)

    for path in ("summary", "tax", "history", "risk", "trades"):
        assert waits(accounts.router, f"/accounts/{path}"), path
    for path in ("", "/history"):
        assert waits(portfolio_routes.router, f"/portfolio{path}"), path


# --- The assistants ----------------------------------------------------------------------------


@pytest.fixture
def assistant(monkeypatch):
    monkeypatch.setattr(mcp_server, "get_access_token", lambda: SimpleNamespace(subject="user_x"))
    monkeypatch.setattr(mcp_server, "limit", limits.CallLimit(1000, 1000))

    def session():
        yield None

    monkeypatch.setattr(mcp_server, "get_session", session)


def test_a_failed_call_says_nothing_of_the_database(assistant):
    with pytest.raises(mcp_server.ToolError) as failed, mcp_server._call():
        raise RuntimeError("SELECT secret FROM portfolios")
    assert "SELECT" not in str(failed.value) and failed.value.__suppress_context__
    with pytest.raises(mcp_server.ToolError, match="in its note"), mcp_server._call():
        raise mcp_server.ToolError("Explain the order in its note")
    assert not mcp_server._running


def test_one_users_assistants_cannot_take_every_thread(assistant):
    with mcp_server._one_of_a_few("other"):
        pass
    for _ in range(mcp_server.CALLS_AT_ONCE):
        mcp_server._running["user_x"] += 1
    try:
        with pytest.raises(mcp_server.ToolError, match="at once"), mcp_server._call():
            pass
    finally:
        mcp_server._running.clear()


def test_many_wrong_tokens_at_once_do_not_all_reach_clerk(monkeypatch):
    asked = []

    class Client:
        def __init__(self, **_k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_a):
            return None

        async def post(self, *_a, **_k):
            asked.append(1)
            await asyncio.sleep(0)
            return SimpleNamespace(status_code=404)

    monkeypatch.setattr(mcp_server.httpx, "AsyncClient", Client)
    monkeypatch.setattr(limits, "token_checks", limits.Budget(60, 10, each=20))
    tokens = mcp_server.ClerkTokens("key", "https://x/mcp")

    async def go():
        return await asyncio.gather(*(tokens.verify_token(f"oat_{i}") for i in range(300)))

    assert set(asyncio.run(go())) == {None} and len(asked) == 20
