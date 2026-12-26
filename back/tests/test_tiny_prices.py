"""Coins worth a tiny fraction of a cent keep their digits (no network, no database)."""

import pandas as pd
import pytest

from app.providers.yahoo import merge_hours
from app.services.chart import _price


@pytest.mark.parametrize(
    ("raw", "kept"),
    [
        (350.3215026855469, 350.3215),
        (48715.26171875, 48715.2617),
        (0.0503172, 0.0503172),
        (3.180000021529e-06, 3.18e-06),
        (0, 0),
    ],
)
def test_prices_lose_the_noise_not_the_digits(raw, kept):
    assert _price(raw) == kept


def frame(rows: dict[str, tuple[float, float, float, float]]) -> pd.DataFrame:
    index = pd.DatetimeIndex(list(rows), tz="UTC")
    return pd.DataFrame(list(rows.values()), index=index, columns=["Open", "High", "Low", "Close"]).assign(Volume=7)


def test_days_take_the_exact_prices_of_their_hours():
    days = frame({f"2026-12-{d}": (3e-6, 3e-6, 3e-6, 3e-6) for d in (22, 23, 24)})
    hours = frame(
        {
            "2026-12-22 12:00": (3.4e-6, 3.5e-6, 3.3e-6, 3.4e-6),
            "2026-12-23 00:00": (3.41e-6, 3.45e-6, 3.4e-6, 3.42e-6),
            "2026-12-23 23:00": (3.42e-6, 3.6e-6, 3.2e-6, 3.25e-6),
            "2026-12-24 00:00": (3.25e-6, 3.26e-6, 3.1e-6, 3.18e-6),
        }
    )
    got = merge_hours(days, hours)
    # The 22nd started before the first hour known: its high or low could be missing.
    assert list(got["Close"]) == [3e-6, 3.25e-6, 3.18e-6]
    assert tuple(got.iloc[1][["Open", "High", "Low"]]) == (3.41e-6, 3.6e-6, 3.2e-6)
    assert list(got["Volume"]) == [7, 7, 7]
    assert merge_hours(days, hours.iloc[:0]) is days
