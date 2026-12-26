"""Backfills market cap/sector for the catalogue (US stocks, then stocks outside the US from the
world job, largest first), a bounded batch at a time, then refreshes profiles older than a month.

Loading one instrument's profile at a time (on a stock page view) never touches the other
~11,000 catalog entries nobody has opened yet. This job fills them in for the catalogue view,
paced gently and run repeatedly (see .github/workflows/profile-backfill.yml) instead of in one
burst, since Yahoo has no published quota and a burst risks degrading access for the whole app.
"""

import datetime as dt
import time

from sqlalchemy import Float, case, func, or_, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import FxRate, Instrument, WorldSnapshot
from app.providers import yahoo
from app.providers.common import ProviderError

BATCH_SIZE = 400
DELAY_BETWEEN_CALLS_S = 0.4
# Yahoo's fundamentals (EPS, margins, analysts) change with each quarter's results: once every
# profile is loaded, the batch's spare room refreshes those older than this.
REFRESH_AFTER = dt.timedelta(days=30)

# In the catalogue: every US instrument, and the stocks outside the US the world job lists. ETFs
# outside the US are too many for this pace: only those someone has opened.
IN_CATALOGUE = or_(
    Instrument.is_us,
    WorldSnapshot.symbol.is_not(None),
    (Instrument.type == "ETF") & Instrument.history_checked_on.is_not(None),
)

# Outside the US, the largest companies first (market cap in EUR at the latest rate).
_RATE = (
    select(FxRate.rate)
    .where(FxRate.currency == Instrument.currency)
    .order_by(FxRate.date.desc())
    .limit(1)
    .correlate(Instrument)
    .scalar_subquery()
)
_CAP_EUR = case(
    (Instrument.currency == "EUR", WorldSnapshot.market_cap.cast(Float)),
    else_=WorldSnapshot.market_cap.cast(Float) / _RATE,
)


def backfill(session: Session, _settings: Settings) -> dict[str, str]:
    pending = session.scalars(
        select(Instrument)
        .outerjoin(WorldSnapshot, WorldSnapshot.symbol == Instrument.symbol)
        .where(IN_CATALOGUE, Instrument.profile_loaded_at.is_(None))
        .order_by(Instrument.is_us.desc(), _CAP_EUR.desc().nulls_last(), Instrument.symbol)
        .limit(BATCH_SIZE)
    ).all()
    # Random order: a profile Yahoo keeps failing to refresh keeps its date (see below), and
    # must not hold up the others batch after batch.
    stale = session.scalars(
        select(Instrument)
        .outerjoin(WorldSnapshot, WorldSnapshot.symbol == Instrument.symbol)
        .where(
            IN_CATALOGUE,
            or_(
                Instrument.profile_loaded_at < dt.datetime.now(dt.UTC) - REFRESH_AFTER,
                # Loaded before profiles kept the price of their market cap: refreshed first,
                # largest first, so market caps can follow the price (catalog_browse).
                Instrument.profile["marketCap"].is_not(None) & Instrument.profile["currentPrice"].is_(None),
            ),
        )
        .order_by(
            Instrument.profile["currentPrice"].is_(None).desc(),
            Instrument.profile["marketCap"].astext.cast(Float).desc().nulls_last(),
            func.random(),
        )
        .limit(BATCH_SIZE - len(pending))
    ).all()

    if not pending and not stale:
        return {"profiles": "ok: nothing to load or refresh"}

    loaded = empty = refreshed = kept = 0
    for i, instrument in enumerate([*pending, *stale]):
        if i:
            time.sleep(DELAY_BETWEEN_CALLS_S)
        first = instrument.profile_loaded_at is None
        try:
            instrument.profile = yahoo.fetch_profile(instrument.symbol)
        except ProviderError:
            if not first:
                # Keep the old figures with their date: the stock page brings the
                # price-dependent ones to today's price from the price on that date.
                kept += 1
                continue
            # Marked as tried either way: a permanently-empty symbol (e.g. a delisted or
            # thinly-covered ticker) must not be re-fetched by every future batch forever.
            # A real visit to its stock page still gets its own retry (see ensure_loaded).
            instrument.profile = {}
            empty += 1
        else:
            if first:
                loaded += 1
            else:
                refreshed += 1
        instrument.profile_loaded_at = dt.datetime.now(dt.UTC)
        session.commit()

    remaining = session.scalar(
        select(func.count(Instrument.symbol))
        .select_from(Instrument)
        .outerjoin(WorldSnapshot, WorldSnapshot.symbol == Instrument.symbol)
        .where(IN_CATALOGUE, Instrument.profile_loaded_at.is_(None))
    )
    return {
        "profiles": f"ok: {loaded} loaded, {empty} empty/failed, {remaining} left; "
        f"{refreshed} refreshed, {kept} kept (refresh failed)"
    }
