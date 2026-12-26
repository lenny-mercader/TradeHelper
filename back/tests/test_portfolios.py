from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.routers.portfolio import order_error
from app.routers.portfolios import PortfolioIn
from app.services import trading


@pytest.mark.parametrize("cash", ["0", "-5", "99.99", "10000000.01"])
def test_starting_cash_has_limits(cash):
    # Refused before anything is read or written: no session needed.
    with pytest.raises(trading.OrderError) as refused:
        trading.create_portfolio(None, "user", "Test", Decimal(cash))
    assert refused.value.code == "bad_initial_cash"
    assert order_error(refused.value).status_code == 400


@pytest.mark.parametrize("cash", ["NaN", "Infinity", "abc"])
def test_starting_cash_is_a_number(cash):
    with pytest.raises(ValidationError):
        PortfolioIn(name="Test", initial_cash=cash)


def test_name_is_trimmed_and_required():
    assert PortfolioIn(name="  IA ", initial_cash=500).name == "IA"
    with pytest.raises(ValidationError):
        PortfolioIn(name="   ", initial_cash=500)


def test_someone_elses_portfolio_is_not_found():
    assert order_error(trading.OrderError("no_portfolio", "Portfolio not found")).status_code == 404
