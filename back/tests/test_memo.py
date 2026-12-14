"""In-memory cache of public results: keys, expiry, size limit, refusing results (no database)."""

import datetime as dt

from sqlalchemy.orm import Session

from app.config import get_settings
from app.services import fx, memo


def counting(seconds=60.0, **options):
    calls = []

    @memo.ttl_cache(seconds, **options)
    def double(session, value, *, factor=2):
        calls.append(value)
        return value * factor

    return double, calls


def test_same_arguments_are_computed_once_whatever_the_session():
    double, calls = counting()
    assert double(Session(), 3) == 6
    assert double(Session(), 3) == 6
    assert calls == [3]


def test_settings_are_left_out_of_the_key_and_lists_are_accepted():
    calls = []

    @memo.ttl_cache(60)
    def total(session, settings, values):
        calls.append(values)
        return sum(values)

    assert total(Session(), get_settings(), [1, 2]) == 3
    assert total(Session(), get_settings(), [1, 2]) == 3
    assert total(Session(), get_settings(), [2, 2]) == 4
    assert len(calls) == 2


def test_keyword_arguments_are_part_of_the_key():
    double, calls = counting()
    assert double(None, 3, factor=3) == 9
    assert double(None, 3) == 6
    assert calls == [3, 3]


def test_entries_expire():
    double, calls = counting(seconds=0)
    double(None, 1)
    double(None, 1)
    assert calls == [1, 1]


def test_oldest_entry_goes_first_when_full():
    double, calls = counting(maxsize=2)
    double(None, 1)
    double(None, 2)
    double(None, 1)  # 1 is now the most recent
    double(None, 3)  # evicts 2
    double(None, 1)
    double(None, 2)
    assert calls == [1, 2, 3, 2]


def test_refused_results_are_not_kept():
    double, calls = counting(keep=lambda value: value < 10)
    double(None, 1)
    double(None, 1)
    double(None, 50)
    double(None, 50)
    assert calls == [1, 50, 50]


def test_clear_all_forgets_everything():
    double, calls = counting()
    double(None, 1)
    memo.clear_all()
    double(None, 1)
    assert calls == [1, 1]


def test_preloaded_converter_matches_rules_of_converter():
    day = dt.date(2026, 1, 5)
    usd = fx.Converter._preloaded("USD", [dt.date(2026, 1, 2), day], [1.25, 2.0])
    assert usd.to_eur(10, dt.date(2026, 1, 1)) == 8  # before the first rate: the oldest one
    assert usd.to_eur(10, dt.date(2026, 1, 3)) == 8
    assert usd.to_eur(10, day) == 5
    assert fx.Converter._preloaded("EUR", [], []).to_eur(10, day) == 10
    assert fx.Converter._preloaded("JPY", [], []).to_eur(10, day) is None
    assert fx.Converter._preloaded(None, [], []).to_eur(10, day) is None
