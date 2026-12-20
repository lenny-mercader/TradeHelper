import datetime as dt

from app.services import risk

DAYS = [dt.date(2026, 1, 1) + dt.timedelta(days=i) for i in range(100)]


def _walk(step):
    level, out = 100.0, []
    for i, d in enumerate(DAYS):
        out.append((d, level))
        level *= 1 + step(i)
    return out


def test_a_copy_of_the_market_has_a_beta_of_one():
    market = _walk(lambda i: 0.01 if i % 2 else -0.008)
    r = risk.compute({"A": 1.0}, {"A": market}, market)
    assert r.sessions == 99
    assert abs(r.beta - 1) < 1e-9 and r.volatility > 0 and r.max_drawdown <= 0


def test_twice_the_moves_twice_the_beta_and_correlated_pair():
    market = _walk(lambda i: 0.01 if i % 2 else -0.008)
    double = _walk(lambda i: 0.02 if i % 2 else -0.016)
    r = risk.compute({"A": 0.5, "B": 0.5}, {"A": market, "B": double}, market)
    assert abs(r.beta - 1.5) < 0.01
    assert r.pairs[0].a == "A" and r.pairs[0].correlation > 0.99


def test_too_little_history_gives_no_figures():
    market = _walk(lambda i: 0.01)[:30]
    r = risk.compute({"A": 1.0}, {"A": market}, market)
    assert r.volatility is None and r.sessions == 29


def test_the_benchmark_has_its_own_figures_over_the_same_sessions():
    market = _walk(lambda i: 0.01 if i % 2 else -0.008)
    double = _walk(lambda i: 0.02 if i % 2 else -0.016)
    r = risk.compute({"B": 1.0}, {"B": double}, market)
    assert abs(r.volatility - 2 * r.market["volatility"]) < 0.01
    assert r.market["max_drawdown"] <= 0 and r.market["annual_return"] is not None
