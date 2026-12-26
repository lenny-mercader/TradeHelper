"""Scheduled jobs, run by GitHub Actions (or locally) with a direct database connection.

    python -m app.jobs daily      # US snapshot, opened instruments, FX rates
    python -m app.jobs catalog    # US instrument catalog (~13 Massive calls, ~2-3 minutes)
    python -m app.jobs profiles   # backfill market cap/sector, 400 symbols at a time (Yahoo)
    python -m app.jobs world      # stocks outside the US above 500 M EUR (Yahoo screener, ~1 min)
    python -m app.jobs crypto     # the 250 largest cryptocurrencies (Yahoo, ~1 min)
    python -m app.jobs etf        # ETFs of the European and US exchanges (Yahoo screener, ~1 min)
    python -m app.jobs intraday   # live prices during sessions: US above 2 bn $, world, crypto

Needs DATABASE_URL (+ MASSIVE_API_KEY for `catalog`). Exits with status 1 if any step failed.
"""

import argparse
import json
import logging
import sys
import traceback

from app.config import get_settings
from app.db import get_session
from app.services.profile_backfill import backfill as profiles_backfill
from app.services.intraday import intraday_refresh
from app.services.refresh import (
    catalog_refresh,
    crypto_refresh,
    daily_refresh,
    etf_refresh,
    world_refresh,
)

JOBS = {
    "daily": daily_refresh,
    "catalog": catalog_refresh,
    "profiles": profiles_backfill,
    "world": world_refresh,
    "crypto": crypto_refresh,
    "etf": etf_refresh,
    "intraday": intraday_refresh,
}


def _quiet() -> None:
    """GitHub shows everything printed here to everybody: yfinance names the stock of each failed
    call, and these are the stocks the users hold or follow."""
    logging.getLogger("yfinance").setLevel(logging.CRITICAL + 1)


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m app.jobs")
    parser.add_argument("job", choices=sorted(JOBS))
    job = JOBS[parser.parse_args().job]

    _quiet()
    settings = get_settings()
    session = next(get_session())
    try:
        results = job(session, settings)
    except Exception as exc:
        # Where it failed, without the message: it may quote a row (a user, a stock).
        traceback.print_tb(exc.__traceback__)
        print(f"error: {type(exc).__name__}")
        return 1
    finally:
        session.close()

    print(json.dumps(results, indent=2, ensure_ascii=False))
    return 1 if any(v.startswith("error") for v in results.values()) else 0


if __name__ == "__main__":
    sys.exit(main())
