"""Short-lived in-memory cache for public results that only change with the daily refresh.

The refresh jobs run elsewhere (GitHub Actions), so the server cannot be told when data
changes: entries simply expire after a few minutes. A page already seen by someone else is
then answered without any SQL query.
"""

import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from functools import wraps
from typing import Any

from sqlalchemy.orm import Session

from app.config import Settings

_registry: list[OrderedDict] = []


def ttl_cache[**P, R](
    seconds: float, maxsize: int = 128, keep: Callable[[Any], bool] = lambda _: True
) -> Callable[[Callable[P, R]], Callable[P, R]]:
    """Cache by arguments, leaving the session and settings out of the key.

    `keep` decides whether a result may be stored (e.g. not when a data source failed).
    Cached values are shared between requests: callers must not modify them."""

    def decorator(fn: Callable[P, R]) -> Callable[P, R]:
        entries: OrderedDict[tuple, tuple[float, R]] = OrderedDict()
        lock = threading.Lock()
        _registry.append(entries)

        @wraps(fn)
        def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
            key = (
                tuple(_hashable(a) for a in args if not _context(a)),
                tuple(sorted((k, _hashable(v)) for k, v in kwargs.items() if not _context(v))),
            )
            now = time.monotonic()
            with lock:
                hit = entries.get(key)
                if hit and now - hit[0] < seconds:
                    entries.move_to_end(key)
                    return hit[1]
            value = fn(*args, **kwargs)
            if keep(value):
                with lock:
                    entries[key] = (now, value)
                    entries.move_to_end(key)
                    while len(entries) > maxsize:
                        entries.popitem(last=False)
            return value

        return wrapper

    return decorator


def _context(value: Any) -> bool:
    return isinstance(value, Session | Settings)


def _hashable(value: Any) -> Any:
    return tuple(value) if isinstance(value, list) else value


def clear_all() -> None:
    """Forget every cached result (tests, or after writing data from the server)."""
    for entries in _registry:
        entries.clear()
