"""API models. Every amount named `close`/`high_52w`... is in EUR; `*_local` is in `currency`."""

import datetime as dt
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field


class Quote(BaseModel):
    symbol: str
    name: str | None
    exchange: str | None
    currency: str | None
    # Yahoo/Massive type: CS, ETF, EQUITY, CRYPTOCURRENCY (fractional orders)...
    type: str | None = None
    date: dt.date | None
    close: float | None
    close_local: float | None
    change_percent: float | None
    volume: int | None
    followed: bool
    # Always false when not followed (favoriting requires being in the watchlist).
    favorite: bool = False


class HistoryPoint(BaseModel):
    date: dt.date
    close: float | None
    close_local: float
    volume: int
    # The day's bar in the stock's currency (candlestick charts are drawn in it).
    open_local: float
    high_local: float
    low_local: float


class SearchResult(BaseModel):
    symbol: str
    name: str | None
    exchange: str | None
    type: str | None


class Mover(BaseModel):
    symbol: str
    name: str | None
    date: dt.date
    close: float | None
    close_local: float
    currency: str
    change_percent: float
    volume: int


class Movers(BaseModel):
    date: dt.date | None
    gainers: list[Mover]
    losers: list[Mover]


class HeatmapTile(BaseModel):
    symbol: str
    name: str | None
    close: float | None
    close_local: float
    currency: str
    change_percent: float
    volume: int
    # Dollar volume (close * volume): the tile size while too few profiles have a market cap.
    dollar_volume: float
    market_cap: float | None  # in Heatmap.cap_currency
    sector: str | None  # Yahoo sector (English), null when the profile has none
    country: str | None = None  # English name, as in the catalog


class Heatmap(BaseModel):
    date: dt.date | None
    # What sizes the tiles: "market_cap", or "dollar_volume" while profiles are missing.
    size_basis: str
    # Currency of the tiles' market_cap: USD for the US market, EUR when countries are mixed
    # or compared (one country outside the US, or one sector worldwide).
    cap_currency: str = "USD"
    # How the map groups its tiles: "sector" (one country), "country" (one sector), or "none"
    # (cryptocurrencies).
    group_by: str = "sector"
    tiles: list[HeatmapTile]


class WatchFigures(BaseModel):
    """A followed stock's figures as of its last stored close (services/watch_figures.py)."""

    symbol: str
    close: float | None = None  # EUR
    close_local: float | None = None
    country: str | None = None
    sector: str | None = None
    # Change in % (EUR) over each period.
    perf_1m: float | None = None
    perf_6m: float | None = None
    perf_ytd: float | None = None
    perf_1y: float | None = None
    perf_5y: float | None = None
    volatility_1y: float | None = None
    high_52w: float | None = None  # in the stock's currency, like low_52w and target_price
    low_52w: float | None = None
    market_cap: float | None = None  # EUR
    pe: float | None = None
    forward_pe: float | None = None
    price_to_book: float | None = None
    dividend_yield: float | None = None  # %
    profit_margin: float | None = None  # fraction, like return_on_equity
    return_on_equity: float | None = None
    average_volume: float | None = None
    target_price: float | None = None
    next_earnings: dt.date | None = None
    ex_dividend: dt.date | None = None


class CompareRow(BaseModel):
    symbol: str
    name: str | None = None
    currency: str | None = None
    close: float | None = None
    perf_1m: float | None = None
    perf_1y: float | None = None
    perf_5y: float | None = None
    volatility_1y: float | None = None
    high_52w: float | None = None
    low_52w: float | None = None
    error: str | None = None


class PerformanceSeries(BaseModel):
    symbol: str
    name: str | None
    currency: str | None
    # Change in % (EUR) since the period start, aligned on PerformanceOut.dates.
    # None before the instrument's first known day.
    values: list[float | None]


class PerformanceOut(BaseModel):
    period: str
    start: dt.date | None
    end: dt.date | None
    dates: list[dt.date]
    series: list[PerformanceSeries]
    # Symbols that could not be computed: invalid_symbol, unknown_symbol, source_unavailable,
    # short_history (the site words them in the user's language).
    errors: dict[str, str]


class NewsArticle(BaseModel):
    title: str
    url: str
    published_at: dt.datetime | None
    # None when the feed gives no image for this article; the front falls back to the source logo.
    image_url: str | None


class NewsFeed(BaseModel):
    id: str
    name: str
    site_url: str
    # Small icon of the source (Google's favicon service), also the fallback for articles with
    # no image.
    logo_url: str
    articles: list[NewsArticle]
    # Set when this feed could not be fetched/parsed; `articles` is then empty (others still show).
    error: str | None = None
    # Language of the titles (en, fr...), None when the feed doesn't say.
    language: str | None = "en"
    # source (a newspaper), stock (Yahoo Finance news of one stock) or custom (added by address).
    kind: str = "source"


class NewsSourceInfo(BaseModel):
    id: str
    name: str
    site_url: str
    logo_url: str
    language: str
    # Themes this newspaper has a feed for.
    themes: list[str]
    # Among the 5 sources shown to visitors.
    default: bool


class NewsCatalog(BaseModel):
    themes: list[str]
    sources: list[NewsSourceInfo]


class CustomFeed(BaseModel):
    url: str
    name: str
    site_url: str | None = None
    language: str | None = None


class NewsStock(BaseModel):
    symbol: str
    name: str | None = None


class NewsPreferences(BaseModel):
    """What a signed-in user reads. Empty lists: no choice made (all newspapers, main feeds)."""

    themes: list[str] = []
    sources: list[str] = []
    stocks: list[NewsStock] = []
    feeds: list[CustomFeed] = []


class NewsPreferencesIn(BaseModel):
    themes: list[str] = []
    sources: list[str] = []
    symbols: list[str] = []
    feeds: list[CustomFeed] = []


class FeedCheckIn(BaseModel):
    url: str


class PersonalNews(BaseModel):
    preferences: NewsPreferences
    # False until the user saves a first choice: the page then shows the visitors' sources.
    personalised: bool
    feeds: list[NewsFeed]


class CatalogRow(BaseModel):
    symbol: str
    name: str | None
    country: str | None
    sector: str | None
    currency: str | None
    close: float | None  # EUR
    change_percent: float | None
    # EUR, like `close` — "—" until the instrument's profile is loaded.
    market_cap: float | None
    pe: float | None = None  # current close / trailing EPS; null without positive earnings
    from_high: float | None = None  # % below the 52-week high (0 = at the high)
    rel_volume: float | None = None  # session volume / average daily volume
    date: dt.date | None  # the session the price and change describe


class CatalogPage(BaseModel):
    rows: list[CatalogRow]
    total: int
    page: int
    page_size: int


class CatalogFacets(BaseModel):
    countries: list[str]
    sectors: list[str]


class CryptoRow(BaseModel):
    rank: int  # by market cap, 1 = largest
    symbol: str
    name: str | None
    close: float | None  # EUR
    close_local: float  # USD
    change_percent: float | None  # over the last complete UTC day
    market_cap: float | None  # EUR
    volume: float | None  # EUR traded over that day
    pegged: bool  # stablecoin, or a wrapped or staked copy of another coin


class CryptoCatalog(BaseModel):
    rows: list[CryptoRow]
    total: int
    page: int
    page_size: int
    date: dt.date | None  # the UTC day the figures cover


class EtfRow(BaseModel):
    symbol: str
    name: str | None
    exchange: str  # Yahoo's code: PAR, GER, PCX... (services/etf.py)
    currency: str | None
    close: float | None  # EUR
    close_local: float
    change_percent: float | None  # last finished session
    date: dt.date
    turnover: float | None  # EUR traded on a usual day
    expense_ratio: float | None  # % a year
    dividend_yield: float | None  # %
    change_1y: float | None  # %, in the listing's currency
    leveraged: bool  # multiplies or inverts the daily move of its index


class EtfCatalog(BaseModel):
    rows: list[EtfRow]
    total: int
    page: int
    page_size: int


class ExchangeCount(BaseModel):
    exchange: str
    count: int


class Vix(BaseModel):
    value: float
    label: str


class OtherListing(BaseModel):
    """The same company on another exchange (a US depositary receipt and its home listing)."""

    symbol: str
    country: str | None  # of the exchange: "United States" for a receipt
    currency: str | None


class FundHolding(BaseModel):
    symbol: str | None
    name: str
    weight: float  # fraction: 0.05 = 5 %


class FundSector(BaseModel):
    sector: str  # like InstrumentProfile.sector
    weight: float


class Fund(BaseModel):
    """What an ETF costs and holds. Lists are empty when Yahoo has nothing."""

    exchange: str | None = None  # Yahoo's code (services/etf.py); null outside the ETF catalogue
    leveraged: bool = False
    expense_ratio: float | None = None  # % a year
    dividend_yield: float | None = None  # %
    family: str | None = None
    category: str | None = None  # US funds only, in English
    # US dollars, US listings only: Yahoo does not say the currency of the others.
    total_assets: float | None = None
    stocks: float | None = None  # fraction of the fund
    bonds: float | None = None
    sectors: list[FundSector] = []
    holdings: list[FundHolding] = []


class InstrumentProfile(BaseModel):
    """Everything for the stock page's tabs beyond the quote itself. All fields optional: not
    every instrument has every field (ETFs have no sector; some tickers lack analyst coverage)."""

    is_us: bool

    # Profile
    sector: str | None = None
    industry: str | None = None
    summary: str | None = None
    country: str | None = None
    website: str | None = None
    employees: int | None = None

    # Valorisation & rentabilité
    market_cap: float | None = None
    trailing_pe: float | None = None
    forward_pe: float | None = None
    enterprise_value: float | None = None
    price_to_book: float | None = None
    profit_margin: float | None = None
    return_on_equity: float | None = None
    debt_to_equity: float | None = None
    eps: float | None = None

    # Analystes
    recommendation: str | None = None
    target_mean_price: float | None = None
    analyst_count: int | None = None

    # Dividende & range 52 semaines
    dividend_yield: float | None = None
    week52_high: float | None = None
    week52_low: float | None = None
    average_volume: int | None = None
    # The session the price-dependent figures above are brought to (latest stored close), and the
    # day Yahoo's figures were taken (EPS, margins, analysts are as of then). Null: unknown.
    price_date: dt.date | None = None  # may be a session still in progress
    fundamentals_date: dt.date | None = None
    other_listings: list[OtherListing] = []
    fund: Fund | None = None  # ETFs only

    # Marché
    transactions_today: int | None = None  # US only (Massive); null otherwise
    vix: Vix | None = None


# --- Paper trading (amounts in EUR, `price`/`fill_price`/`*_local` in the instrument's currency)


class OrderIn(BaseModel):
    symbol: str
    side: Literal["buy", "sell", "short", "cover"]
    type: Literal["market", "limit", "stop"]
    # Whole shares for stocks; up to 8 decimals for cryptocurrencies (checked by the service).
    quantity: Decimal
    # Limit price or stop trigger; ignored for market orders.
    price: Decimal | None = None
    # Why the trader places it (their journal), at most 280 characters.
    note: str | None = Field(default=None, max_length=280)
    # Buys only: exits placed once the buy fills (stop below, target above), first one wins.
    stop_loss: Decimal | None = None
    take_profit: Decimal | None = None


class OrderOut(BaseModel):
    id: int
    symbol: str
    name: str | None
    currency: str | None
    side: str
    type: str
    quantity: float
    price: float | None
    status: str
    placed_at: dt.datetime
    placed_on: dt.date
    reserved: float | None
    filled_on: dt.date | None
    fill_price: float | None
    fill_amount: float | None
    fee: float | None  # simulated brokerage fee, EUR (null: placed before fees, or not filled)
    note: str | None
    closed_at: dt.datetime | None
    # Rejected orders: JSON {code, params} (older rows: plain French text).
    reason: str | None
    stop_loss: float | None = None
    take_profit: float | None = None
    parent_id: int | None = None  # the buy whose exit this sell is


class PositionOut(BaseModel):
    symbol: str
    name: str | None
    currency: str | None
    quantity: float
    average_cost: float
    cost: float
    close: float | None
    close_local: float | None
    date: dt.date | None
    value: float | None
    pnl: float | None
    pnl_percent: float | None
    weight: float | None
    sector: str
    country: str
    # Set when `close` is an intraday price (delayed up to ~15 min), not a daily close.
    live_as_of: dt.datetime | None = None


class AllocationSlice(BaseModel):
    label: str
    percent: float


class JournalOut(BaseModel):
    trades: int
    wins: int
    win_rate: float | None
    average_gain: float | None
    average_loss: float | None


class PortfolioOut(BaseModel):
    initial_cash: float
    cash: float
    # Cash set aside by pending buy orders, and blocked by short positions;
    # `available` = cash - reserved - collateral.
    reserved: float
    collateral: float = 0
    available: float
    positions_value: float
    total: float
    pnl: float
    pnl_percent: float
    realized: float
    fees: float
    journal: JournalOut
    started_on: dt.date
    # S&P 500 change (EUR) over the same period, for comparison.
    benchmark: str = "sp500"  # the index of `benchmark_percent`
    benchmark_percent: float | None
    positions: list[PositionOut]
    allocation: dict[str, list[AllocationSlice]]
    # Latest intraday price used in the valuation, if any.
    live_as_of: dt.datetime | None = None


class PortfolioHistory(BaseModel):
    dates: list[dt.date]
    values: list[float]
    # Value the initial cash would have if put in the S&P 500 on the start day.
    benchmark: list[float | None]
    benchmark_key: str = "sp500"  # the index of `benchmark`


class ChartPoint(BaseModel):
    time: dt.datetime
    close: float | None  # EUR; null on the MAX range (see Chart.in_eur)
    close_local: float
    volume: int
    open_local: float
    high_local: float
    low_local: float


class Chart(BaseModel):
    """Intraday (1D, 5D) or weekly (MAX) bars for the stock page chart."""

    symbol: str
    range: str
    currency: str | None
    # False for MAX: values are in `currency` (no EUR rate for decades-old closes).
    in_eur: bool
    points: list[ChartPoint]
    previous_close: float | None  # same unit as the points: the 1D chart's reference line
    previous_close_local: float | None


class LiveQuote(BaseModel):
    """The latest price (Yahoo): the session in progress, delayed up to ~15 minutes, or a close."""

    symbol: str
    price: float | None  # EUR
    price_local: float
    currency: str | None
    change_percent: float | None
    as_of: dt.datetime
    session_date: dt.date
    volume: int | None = None  # shares traded in that session so far
    # The price is one of a session still trading, not a close.
    recent: bool
    # Its market trades right now, whatever price is given (see routers/deps.closing).
    market_open: bool = False
