"""Yahoo Finance via yfinance: worldwide coverage, unofficial (may break or be rate limited)."""

import datetime as dt
import math
from dataclasses import dataclass
from decimal import Decimal
from functools import partial
from typing import Any
from zoneinfo import ZoneInfo

import pandas as pd
import yfinance as yf
from yfinance import exceptions as yf_exc

from app.providers.common import Bar, NotFoundError, ProviderError, to_decimal

# Quote sub-units: (major currency, divisor). London quotes in pence, Johannesburg in cents...
SUBUNITS = {"GBp": ("GBP", 100), "GBX": ("GBP", 100), "ZAc": ("ZAR", 100), "ILA": ("ILS", 100)}

SEARCH_TYPES = {"EQUITY", "ETF", "CRYPTOCURRENCY"}


def normalize_currency(currency: str | None) -> tuple[str | None, int]:
    if currency in SUBUNITS:
        return SUBUNITS[currency]
    return (currency.upper() if currency else None), 1


@dataclass
class History:
    bars: list[Bar]
    currency: str | None
    name: str | None
    exchange: str | None
    type: str | None
    # A split happened after the first returned day: older stored bars are on another scale.
    split_after_start: bool = False


def _call(fn: Any, *args: Any, **kwargs: Any) -> Any:
    try:
        return fn(*args, **kwargs)
    except yf_exc.YFRateLimitError:
        raise ProviderError("Yahoo rate limit") from None
    except (yf_exc.YFPricesMissingError, yf_exc.YFTzMissingError, yf_exc.YFTickerMissingError):
        raise NotFoundError("Yahoo: unknown symbol") from None
    except Exception as exc:  # network errors, Yahoo format changes...
        raise ProviderError(f"Yahoo error ({type(exc).__name__})") from None


# Yahoo rounds daily, weekly and monthly prices to 6 decimals: 0.000003 for days on end for some
# coins, whose hourly prices are exact. It keeps those for 730 days.
COARSE_BELOW = 1e-4
HOURS_KEPT = dt.timedelta(days=728)
OHLC = ["Open", "High", "Low", "Close"]


def merge_hours(df: pd.DataFrame, hours: pd.DataFrame) -> pd.DataFrame:
    """`df` (longer bars) with the prices of the hours each bar is made of; bars that started
    before the first hour keep their own."""
    if hours.empty:
        return df
    bar = df.index.searchsorted(hours.index, side="right") - 1
    made = hours.groupby(bar).agg({"Open": "first", "High": "max", "Low": "min", "Close": "last"})
    made = made[[i >= 0 and df.index[i] >= hours.index[0] for i in made.index]]
    df = df.copy()
    df.iloc[made.index, [df.columns.get_loc(c) for c in OHLC]] = made[OHLC].to_numpy()
    return df


def _exact(ticker: yf.Ticker, df: pd.DataFrame, meta: dict[str, Any]) -> pd.DataFrame:
    """The bars of a coin worth a tiny fraction of a cent, with prices finer than 6 decimals."""
    closes = df["Close"].dropna()
    if meta.get("instrumentType") != "CRYPTOCURRENCY" or closes.empty or closes.iloc[-1] >= COARSE_BELOW:
        return df
    start = max(df.index[0].date(), dt.date.today() - HOURS_KEPT)
    try:
        hours = _call(ticker.history, start=start.isoformat(), interval="60m", auto_adjust=False)
    except ProviderError:  # the rounded prices are better than none
        return df
    return merge_hours(df, hours.dropna(subset=OHLC))


# Yahoo gives some London funds in pounds one day and in pence the next, always labelled pence.
# No real move between two bars comes close to these ratios.
UNIT_JUMP = (40, 250)


def to_unit_of(reference: float, value: float) -> int | float:
    """What to multiply `value` by to be in the unit (pounds or pence) of `reference`."""
    if not (reference > 0 and value > 0):
        return 1
    low, high = UNIT_JUMP
    ratio = reference / value
    if low < ratio < high:
        return 100
    return 0.01 if low < 1 / ratio < high else 1


def same_unit(df: pd.DataFrame) -> tuple[pd.DataFrame, bool]:
    """Pence quotes with every price in the unit of the last bar, and whether any was not."""
    df = df.dropna(subset=OHLC).copy()
    prices = df[OHLC].to_numpy(dtype=float, copy=True)
    changed = False
    reference = prices[-1][3] if len(prices) else 0
    for bar in reversed(prices):  # each bar against the next one, already in the right unit
        for i in (3, 0, 1, 2):  # the close first: the others are compared to it
            factor = to_unit_of(reference, bar[i])
            if factor != 1:
                bar[i] *= factor
                changed = True
            if i == 3:
                reference = bar[3]
    df[OHLC] = prices
    return df, changed


def fetch_history(symbol: str, start: dt.date) -> History:
    """Daily bars from `start` (split-adjusted, not dividend-adjusted), in the major currency unit."""
    ticker = yf.Ticker(symbol)
    df = _call(
        ticker.history,
        start=start.isoformat(),
        interval="1d",
        auto_adjust=False,
        actions=True,
        raise_errors=True,
    )
    splits = df["Stock Splits"] if "Stock Splits" in df else None
    split_after_start = bool(splits is not None and (splits.iloc[1:].fillna(0) != 0).any())
    meta = ticker.history_metadata or {}
    currency, divisor = normalize_currency(meta.get("currency"))
    df = _exact(ticker, df, meta)
    if divisor > 1:
        df, mixed = same_unit(df)
        # The bars already stored may be in the other unit: reload everything, like after a split.
        split_after_start = split_after_start or mixed

    bars: list[Bar] = []
    for ts, row in df.iterrows():
        values = [row.get(c) for c in ("Open", "High", "Low", "Close")]
        if any(v is None or math.isnan(v) for v in values):
            continue
        o, h, low, c = (to_decimal(v) / divisor for v in values)
        volume = row.get("Volume")
        bars.append(
            Bar(
                symbol=symbol,
                date=ts.date(),
                open=o,
                high=h,
                low=low,
                close=c,
                volume=0 if volume is None or math.isnan(volume) else int(volume),
                transactions=0,
            )
        )
    if not bars:
        raise NotFoundError(f"Yahoo: no data for {symbol}")

    return History(
        bars=bars,
        currency=currency,
        name=meta.get("longName") or meta.get("shortName"),
        exchange=meta.get("fullExchangeName") or meta.get("exchangeName"),
        type=meta.get("instrumentType"),
        split_after_start=split_after_start,
    )


def search(query: str, limit: int = 10) -> list[dict[str, str | None]]:
    quotes = _call(lambda: yf.Search(query, max_results=limit, news_count=0).quotes)
    return [
        {
            "symbol": q["symbol"],
            "name": q.get("longname") or q.get("shortname"),
            "exchange": q.get("exchDisp") or q.get("exchange"),
            "type": q.get("quoteType"),
        }
        for q in quotes
        if q.get("symbol") and q.get("quoteType") in SEARCH_TYPES
    ]


# Yahoo fields kept for the stock page's "profile" tabs (curated subset of a much larger dict;
# not every field exists for every instrument, e.g. ETFs have no sector/employees).
PROFILE_FIELDS = (
    "sector",
    "industry",
    "longBusinessSummary",
    "country",
    "website",
    "fullTimeEmployees",
    "marketCap",
    # The price the market cap above was computed at: brought to the latest price elsewhere.
    "currentPrice",
    "trailingPE",
    "forwardPE",
    "enterpriseValue",
    "priceToBook",
    "profitMargins",
    "returnOnEquity",
    "debtToEquity",
    "trailingEps",
    "dividendYield",
    "fiftyTwoWeekHigh",
    "fiftyTwoWeekLow",
    "averageVolume",
    "recommendationKey",
    "targetMeanPrice",
    "numberOfAnalystOpinions",
)


# Yahoo's sector keys in a fund's breakdown, as company profiles write them.
FUND_SECTORS = {
    "technology": "Technology",
    "communication_services": "Communication Services",
    "consumer_cyclical": "Consumer Cyclical",
    "consumer_defensive": "Consumer Defensive",
    "financial_services": "Financial Services",
    "healthcare": "Healthcare",
    "industrials": "Industrials",
    "energy": "Energy",
    "basic_materials": "Basic Materials",
    "realestate": "Real Estate",
    "utilities": "Utilities",
}


def fetch_fund(symbol: str, info: dict[str, Any]) -> dict[str, Any]:
    """What an ETF costs and holds, for its page. Weights are fractions (0.05 = 5 %). Empty lists
    where Yahoo has nothing: gold or crypto products, and the holdings of swap-based funds."""
    fund: dict[str, Any] = {
        "family": info.get("fundFamily"),
        "category": info.get("category"),
        "expense_ratio": info.get("netExpenseRatio"),
        "total_assets": info.get("totalAssets"),
        "sectors": [],
        "holdings": [],
        "stocks": None,
        "bonds": None,
    }
    try:
        data = _call(lambda: yf.Ticker(symbol).funds_data)
        sectors = _call(lambda: data.sector_weightings) or {}
        classes = _call(lambda: data.asset_classes) or {}
        top = _call(lambda: data.top_holdings)
    except ProviderError:
        return fund  # its fee and manager are still worth showing
    fund["sectors"] = sorted(
        ([FUND_SECTORS[k], float(w)] for k, w in sectors.items() if k in FUND_SECTORS and w and w > 0),
        key=lambda s: -s[1],
    )
    fund["stocks"], fund["bonds"] = classes.get("stockPosition"), classes.get("bondPosition")
    if top is not None and not top.empty:
        fund["holdings"] = [
            {"symbol": str(s) if s and str(s) != "nan" else None, "name": str(row["Name"]), "weight": float(row["Holding Percent"])}
            for s, row in top.iterrows()
        ]
    return fund


def fetch_profile(symbol: str) -> dict[str, Any]:
    """Company profile/fundamentals, a heavier call than history: fetched on an instrument's first
    view, then refreshed monthly by the profile job."""
    info = _call(yf.Ticker(symbol).get_info)
    curated = {k: info[k] for k in PROFILE_FIELDS if info.get(k) is not None}
    if info.get("quoteType") == "ETF":
        curated["fund"] = fetch_fund(symbol, info)
    if not curated:
        # get_info() can return a thin/degraded dict with no exception (seen from Render's IP
        # even though history() works fine there); treat that as a failure too, so it gets
        # retried on a later view instead of being cached as permanently empty.
        raise ProviderError("Yahoo: empty profile")
    return curated


@dataclass
class Intraday:
    """Latest trade of the current (or last) session, usually delayed up to ~15 minutes."""

    price: Decimal  # major currency unit
    as_of: dt.datetime  # UTC
    session_date: dt.date  # in the exchange's time zone
    previous_close: Decimal | None  # previous session's close, major currency unit
    currency: str | None
    volume: int | None = None  # shares traded in that session so far
    # That session's bar so far, and its regular hours (half days included) when Yahoo gives them.
    open: Decimal | None = None
    high: Decimal | None = None
    low: Decimal | None = None
    opens_at: dt.datetime | None = None
    closes_at: dt.datetime | None = None


def _as_datetime(value: Any, tz_name: str | None) -> dt.datetime | None:
    """Yahoo gives epoch seconds; some yfinance versions already turn them into datetimes."""
    tz = ZoneInfo(tz_name) if tz_name else dt.UTC
    if isinstance(value, dt.datetime):
        return value if value.tzinfo else value.replace(tzinfo=tz)
    if isinstance(value, (int, float)):
        return dt.datetime.fromtimestamp(value, tz)
    return None


def fetch_intraday(symbol: str) -> Intraday:
    """Current price from the chart metadata (one light call; the official close once closed)."""
    ticker = yf.Ticker(symbol)
    df = _call(ticker.history, period="1d", interval="1d", auto_adjust=False, raise_errors=True)
    meta = ticker.history_metadata or {}
    volumes = df["Volume"].dropna() if "Volume" in df else []
    volume = int(volumes.iloc[-1]) if len(volumes) else None
    bars = df.dropna(subset=["Open", "High", "Low"])
    bar = bars.iloc[-1] if len(bars) else None
    price = meta.get("regularMarketPrice")
    when = _as_datetime(meta.get("regularMarketTime"), meta.get("exchangeTimezoneName"))
    if price is None or when is None:
        raise ProviderError("Yahoo: no current price")
    currency, divisor = normalize_currency(meta.get("currency"))
    previous = meta.get("chartPreviousClose") or meta.get("previousClose")
    hours = (meta.get("currentTradingPeriod") or {}).get("regular") or {}
    tz_name = meta.get("exchangeTimezoneName")
    return Intraday(
        price=to_decimal(price) / divisor,
        as_of=when.astimezone(dt.UTC),
        session_date=when.date(),
        previous_close=to_decimal(previous) / divisor if previous else None,
        currency=currency,
        volume=volume,
        open=to_decimal(bar["Open"]) / divisor if bar is not None else None,
        high=to_decimal(bar["High"]) / divisor if bar is not None else None,
        low=to_decimal(bar["Low"]) / divisor if bar is not None else None,
        opens_at=_as_datetime(hours.get("start"), tz_name),
        closes_at=_as_datetime(hours.get("end"), tz_name),
    )


@dataclass
class SeriesBar:
    time: dt.datetime  # UTC, start of the bar
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: int


@dataclass
class Series:
    """Bars of one chart range (intraday or weekly), closes in the major currency unit."""

    points: list["SeriesBar"]
    currency: str | None
    exchange_tz: str | None
    previous_close: Decimal | None  # close before the range (the previous session for "1d")


def fetch_series(symbol: str, period: str, interval: str) -> Series:
    ticker = yf.Ticker(symbol)
    df = _call(
        ticker.history,
        period=period,
        interval=interval,
        auto_adjust=False,
        prepost=False,
        raise_errors=True,
    )
    meta = ticker.history_metadata or {}
    currency, divisor = normalize_currency(meta.get("currency"))
    if interval in ("1wk", "1mo"):
        df = _exact(ticker, df, meta)
    previous = meta.get("chartPreviousClose")
    if divisor > 1:
        df, _ = same_unit(df)
        if previous and len(df):
            previous *= to_unit_of(float(df["Open"].iloc[0]), previous)
    points: list[SeriesBar] = []
    for ts, row in df.iterrows():
        values = [row.get(c) for c in ("Open", "High", "Low", "Close")]
        if any(v is None or math.isnan(v) for v in values):
            continue
        o, h, low, c = (to_decimal(v) / divisor for v in values)
        volume = row.get("Volume")
        points.append(
            SeriesBar(
                time=ts.to_pydatetime().astimezone(dt.UTC),
                open=o,
                high=h,
                low=low,
                close=c,
                volume=0 if volume is None or math.isnan(volume) else int(volume),
            )
        )
    if not points:
        raise NotFoundError(f"Yahoo: no {period} data for {symbol}")
    return Series(
        points=points,
        currency=currency,
        exchange_tz=meta.get("exchangeTimezoneName"),
        previous_close=to_decimal(previous) / divisor if previous else None,
    )


SCREEN_PAGE = 250  # the screener's maximum page size


def screen_exchange(exchange: str, min_market_cap: float, max_results: int = 5000) -> list[dict[str, Any]]:
    """Raw screener quotes of one exchange above a market cap (in the exchange's currency),
    largest first. One call per 250 quotes."""
    query = yf.EquityQuery(
        "and",
        [
            yf.EquityQuery("eq", ["exchange", exchange]),
            yf.EquityQuery("gt", ["intradaymarketcap", min_market_cap]),
        ],
    )
    quotes: list[dict[str, Any]] = []
    offset = 0
    while offset < max_results:
        page = _call(
            yf.screen, query, offset=offset, size=SCREEN_PAGE, sortField="intradaymarketcap", sortAsc=False
        )
        quotes += page.get("quotes") or []
        offset += SCREEN_PAGE
        if offset >= (page.get("total") or 0):
            break
    return quotes


def screen_etfs(exchange: str, max_results: int = 9000) -> list[dict[str, Any]]:
    """Raw screener quotes of every ETF listed on one exchange. One call per 250 quotes."""
    query = yf.ETFQuery("eq", ["exchange", exchange])
    quotes: list[dict[str, Any]] = []
    offset = 0
    while offset < max_results:
        ask = partial(yf.screen, query, offset=offset, size=SCREEN_PAGE, sortField="fundnetassets", sortAsc=False)
        try:
            page = _call(ask)
        except ProviderError:
            page = _call(ask)  # one page in a hundred times out: asked once more
        quotes += page.get("quotes") or []
        offset += SCREEN_PAGE
        if offset >= (page.get("total") or 0):
            break
    return quotes


def fetch_vix() -> float | None:
    """Latest CBOE Volatility Index close (market-wide, not per-symbol; cached by the caller)."""
    df = _call(yf.Ticker("^VIX").history, period="5d", raise_errors=True)
    closes = df["Close"].dropna()
    return float(closes.iloc[-1]) if len(closes) else None


def fx_history(currency: str, start: dt.date) -> list[tuple[dt.date, float]]:
    """Units of `currency` per 1 EUR, for currencies the ECB does not publish."""
    df = _call(
        yf.Ticker(f"EUR{currency}=X").history,
        start=start.isoformat(),
        interval="1d",
        raise_errors=True,
    )
    return [
        (ts.date(), float(row["Close"]))
        for ts, row in df.iterrows()
        if not math.isnan(row["Close"]) and row["Close"] > 0
    ]


def screen_crypto(count: int = SCREEN_PAGE) -> list[dict[str, Any]]:
    """Raw quotes of the `count` (at most 250) largest cryptocurrencies in US dollars (BTC-USD...),
    by market cap, in one call."""
    page = _call(yf.screen, "all_cryptocurrencies_us", count=min(count, SCREEN_PAGE))
    return (page.get("quotes") or [])[:count]


def daily_closes(symbols: list[str], days: int = 5) -> dict[str, list[tuple[dt.date, Decimal, int]]]:
    """The last `days` daily (date, close, volume) of each symbol, oldest first, in one batched
    download. Symbols without data are left out."""
    if not symbols:
        return {}
    df = _call(
        yf.download,
        symbols,
        period=f"{days}d",
        interval="1d",
        group_by="ticker",
        auto_adjust=False,
        actions=False,
        threads=True,
        progress=False,
    )
    out: dict[str, list[tuple[dt.date, Decimal, int]]] = {}
    for symbol in symbols:
        if symbol not in df.columns.get_level_values(0):
            continue
        rows = []
        for ts, row in df[symbol].iterrows():
            close, volume = row.get("Close"), row.get("Volume")
            if close is None or math.isnan(close):
                continue
            rows.append((ts.date(), to_decimal(close), 0 if volume is None or math.isnan(volume) else int(volume)))
        if rows:
            out[symbol] = rows
    return out


@dataclass
class Calendar:
    """A company's next events (Yahoo): earnings date(s), ex-dividend and payment dates."""

    earnings: list[dt.date]
    eps_estimate: float | None
    ex_dividend: dt.date | None
    dividend: dt.date | None


def fetch_calendar(symbol: str) -> Calendar:
    data = _call(lambda: yf.Ticker(symbol).calendar) or {}

    def day(value: Any) -> dt.date | None:
        if isinstance(value, dt.datetime):
            return value.date()
        return value if isinstance(value, dt.date) else None

    earnings = [d for d in (day(v) for v in data.get("Earnings Date") or []) if d]
    eps = data.get("Earnings Average")
    return Calendar(
        earnings=earnings,
        eps_estimate=float(eps) if isinstance(eps, int | float) and math.isfinite(eps) else None,
        ex_dividend=day(data.get("Ex-Dividend Date")),
        dividend=day(data.get("Dividend Date")),
    )


def session_over(q: dict[str, Any], now: dt.datetime | None = None) -> bool:
    """Whether a screener quote's price is the close of its session (not one still trading)."""
    state = q.get("marketState")
    if state:
        return state != "REGULAR"
    when = q.get("regularMarketTime")
    now = now or dt.datetime.now(dt.UTC)
    return isinstance(when, (int, float)) and now.timestamp() - when > 2 * 3600
