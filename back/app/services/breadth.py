"""Market structure: how many US stocks rose or fell in the last session, and how each sector did
over 1 week, 1 month and 3 months (through the 11 sector ETFs of the S&P 500)."""

import datetime as dt
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import DailyPrice, Instrument, UsSnapshot
from app.providers.common import ProviderError
from app.services import instruments
from app.services.catalog_browse import US_STOCK_TYPES

# The S&P 500's sector ETFs, named like the catalogue's sectors (the site translates them).
SECTOR_ETFS = {
    "XLK": "Technology",
    "XLC": "Communication Services",
    "XLY": "Consumer Cyclical",
    "XLP": "Consumer Defensive",
    "XLV": "Healthcare",
    "XLF": "Financial Services",
    "XLI": "Industrials",
    "XLE": "Energy",
    "XLB": "Basic Materials",
    "XLRE": "Real Estate",
    "XLU": "Utilities",
}
PERIODS = {"1w": 7, "1m": 30, "3m": 91}  # calendar days back


@dataclass
class Breadth:
    date: dt.date | None
    advancing: int
    declining: int
    unchanged: int


def breadth(session: Session) -> Breadth:
    change = UsSnapshot.close - UsSnapshot.prev_close
    row = session.execute(
        select(
            func.max(UsSnapshot.date),
            func.count().filter(change > 0),
            func.count().filter(change < 0),
            func.count().filter(change == 0),
        )
        .join(Instrument, Instrument.symbol == UsSnapshot.symbol)
        .where(Instrument.type.in_(US_STOCK_TYPES), UsSnapshot.prev_close > 0, UsSnapshot.split.is_(False))
    ).one()
    return Breadth(row[0], row[1], row[2], row[3])


@dataclass
class SectorMove:
    sector: str
    etf: str
    changes: dict[str, float | None]  # period: % change in USD


def rotation(session: Session, settings: Settings) -> list[SectorMove]:
    out = []
    for etf, sector in SECTOR_ETFS.items():
        try:
            instruments.ensure_loaded(session, settings, etf)
        except ProviderError:  # NotFoundError included
            continue
        rows = session.execute(
            select(DailyPrice.date, DailyPrice.close)
            .where(DailyPrice.symbol == etf, DailyPrice.date >= dt.date.today() - dt.timedelta(days=100))
            .order_by(DailyPrice.date)
        ).all()
        if not rows:
            continue
        last_date, last = rows[-1]
        changes = {}
        for name, days in PERIODS.items():
            start = [c for d, c in rows if d <= last_date - dt.timedelta(days=days)]
            changes[name] = (float(last) / float(start[-1]) - 1) * 100 if start else None
        out.append(SectorMove(sector, etf, changes))
    out.sort(key=lambda m: -(m.changes.get("1m") or -1e9))
    return out


