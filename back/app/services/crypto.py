"""The largest cryptocurrencies, from Yahoo (screener for the list, then their daily closes).

Each one is an instrument like a stock (Yahoo symbol BTC-USD, priced in US dollars): history,
charts and live prices load on demand like any Yahoo symbol. The catalogue, the heatmap and
search use `crypto_snapshot`, the last complete UTC day of each, refreshed by the daily job.

Crypto trades around the clock: a "day" is a UTC calendar day, like Yahoo's daily bars.
"""

import datetime as dt
import re
from decimal import Decimal
from typing import Any

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.models import CryptoSnapshot, Instrument
from app.providers import yahoo
from app.services import fx
from app.services.upsert import upsert

TYPE = "CRYPTOCURRENCY"
# The market's name where the catalogue and the heatmap expect a country.
MARKET = "Crypto"
COUNT = 250
# Yahoo rounds the daily prices of the tiniest coins to one digit (SHIB at 0.000003 every day):
# their history and daily change would be wrong, so they are left out.
MIN_PRICE_USD = 0.001

# Tokens that track something else: stablecoins (a currency or gold) and wrapped or staked
# copies of another coin. In the catalogue, but kept off the heatmap, where they would only
# show a flat tile or repeat Bitcoin and Ether.
PEGGED = {
    # US dollar, euro and gold stablecoins
    "USDT", "USDC", "DAI", "USDE", "USDS", "FDUSD", "PYUSD", "TUSD", "USDD", "USD1", "RLUSD",
    "USDG", "USDF", "USD0", "USDX", "USDP", "GUSD", "BUSD", "FRAX", "LUSD", "CRVUSD", "GHO",
    "USDY", "USDB", "SUSDE", "SUSDS", "BUIDL", "USTB", "USYC", "OUSG", "EURC", "EURS", "EURT",
    "PAXG", "XAUT", "USDTB", "USDAI", "FRXUSD", "DEUSD", "USDO", "AUSD", "USDZ", "SRUSD",
    # wrapped and liquid-staking copies of BTC, ETH, SOL...
    "WBTC", "CBBTC", "LBTC", "TBTC", "SOLVBTC", "BTCB", "WETH", "STETH", "WSTETH", "WEETH",
    "EETH", "RETH", "CBETH", "WBETH", "METH", "RSETH", "EZETH", "OSETH", "SWETH", "LSETH",
    "BETH", "JITOSOL", "MSOL", "BNSOL", "JUPSOL", "SSOL", "STSOL", "WBNB", "WTRX", "STHYPE",
    "KHYPE", "WHYPE", "CLBTC", "ENZOBTC", "UNIBTC", "PUMPBTC", "FBTC",
}


def base(symbol: str) -> str:
    """BTC for BTC-USD; HYPE for HYPE32196-USD (Yahoo numbers tickers that collide)."""
    return re.sub(r"\d+$", "", symbol.rsplit("-", 1)[0])


def is_pegged(symbol: str) -> bool:
    return base(symbol) in PEGGED


def clean_name(name: str) -> str:
    """"Bitcoin USD" -> "Bitcoin": the pair's currency is not part of the coin's name."""
    return re.sub(r"\s+USD$", "", name.strip())


def _listed(q: dict[str, Any]) -> bool:
    return (
        q.get("quoteType") == TYPE
        and q.get("currency") == "USD"
        and bool(q.get("symbol"))
        and bool(q.get("marketCap"))
        and (q.get("regularMarketPrice") or 0) >= MIN_PRICE_USD
        and bool(q.get("longName") or q.get("shortName"))
    )


def refresh_crypto(session: Session, today: dt.date | None = None) -> str:
    """Store the largest cryptocurrencies and their last complete UTC day."""
    today = today or dt.datetime.now(dt.UTC).date()
    quotes = [q for q in yahoo.screen_crypto(COUNT) if _listed(q)]
    if not quotes:
        return "error: Yahoo listed no cryptocurrency"
    closes = yahoo.daily_closes([q["symbol"] for q in quotes])

    instruments: list[dict[str, Any]] = []
    snapshots: list[dict[str, Any]] = []
    for rank, q in enumerate(quotes, start=1):
        # Today's bar is still moving: the snapshot is the last complete day, like a session.
        days = [d for d in closes.get(q["symbol"], []) if d[0] < today]
        if not days:
            continue
        day, close, volume = days[-1]
        if close < Decimal(str(MIN_PRICE_USD)):
            continue
        prev = days[-2][1] if len(days) > 1 and (day - days[-2][0]).days == 1 else None
        instruments.append(
            {
                "symbol": q["symbol"],
                "name": clean_name(q.get("longName") or q.get("shortName")),
                "exchange": "Crypto",
                "currency": "USD",
                "type": TYPE,
                "is_us": False,
                "country": None,
            }
        )
        snapshots.append(
            {
                "symbol": q["symbol"],
                "date": day,
                "close": close,
                "prev_close": prev,
                "volume": volume or None,
                "market_cap": Decimal(str(round(float(q["marketCap"]), 2))),
                "rank": rank,
            }
        )

    if not snapshots:
        # Keep yesterday's catalogue rather than emptying it on a Yahoo hiccup.
        return "error: Yahoo returned no daily data for the cryptocurrencies"

    upsert(
        session,
        Instrument,
        instruments,
        ("symbol",),
        # Descriptive fields only: history and profile columns are left alone.
        ("name", "exchange", "currency", "type"),
    )
    upsert(
        session,
        CryptoSnapshot,
        snapshots,
        ("symbol",),
        ("date", "close", "prev_close", "volume", "market_cap", "rank"),
    )
    # Out of the top now: out of the catalogue (still openable, like any Yahoo symbol).
    session.execute(
        delete(CryptoSnapshot).where(CryptoSnapshot.symbol.not_in([s["symbol"] for s in snapshots]))
    )
    session.commit()
    fx.ensure_currency(session, "USD")

    missing = len(quotes) - len(snapshots)
    newest = max(s["date"] for s in snapshots)
    summary = f"{len(snapshots)} cryptocurrencies on {newest}" + (f", {missing} without daily data" if missing else "")
    return f"ok: {summary}"
