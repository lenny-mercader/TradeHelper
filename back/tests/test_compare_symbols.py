"""The comparator's list of symbols, as given in the address (no database)."""

import pytest
from fastapi import HTTPException

from app.routers.compare import MAX_SYMBOLS, _wanted


def test_symbols_are_cleaned_and_kept_in_order():
    assert _wanted(" mc.pa, AAPL,,aapl ") == ("MC.PA", "AAPL")


@pytest.mark.parametrize("symbols", ["", " , ", ",".join(f"S{i}" for i in range(MAX_SYMBOLS + 1))])
def test_none_or_too_many_are_refused(symbols):
    with pytest.raises(HTTPException) as refused:
        _wanted(symbols)
    assert refused.value.status_code == 400
