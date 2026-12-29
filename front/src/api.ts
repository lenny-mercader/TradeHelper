import { type Coded, coded } from './i18n/errors'
import { storedPriceMode } from './hooks/useSettings'
// Every `close` / `high_52w` / ... is in EUR; `close_local` is in the instrument's `currency`.

export type Quote = {
  symbol: string
  name: string | null
  exchange: string | null
  currency: string | null
  /** CS, ETF, EQUITY, CRYPTOCURRENCY (orders down to 8 decimals)... */
  type?: string | null
  date: string | null
  close: number | null
  close_local: number | null
  change_percent: number | null
  volume: number | null
  followed: boolean
  favorite: boolean
}

/** The day's bar in the stock's currency (`*_local`), and its close in EUR. */
export type HistoryPoint = {
  date: string
  close: number | null
  close_local: number
  volume: number
  open_local: number
  high_local: number
  low_local: number
}

/** Ranges served by Yahoo (intraday, weekly); the others come from the daily history. */
/** The chart API's ranges: 1D, 5D, 1M, MAX, or "<period>_<bar length>" in pro mode. */
export type ChartRange = string

export type Chart = {
  symbol: string
  range: ChartRange
  currency: string | null
  /** False for MAX: values are in `currency` (no EUR rate for decades-old closes). */
  in_eur: boolean
  points: {
    time: string
    close: number | null
    close_local: number
    volume: number
    open_local: number
    high_local: number
    low_local: number
  }[]
  /** Same unit as the points: the 1D chart's reference line. */
  previous_close: number | null
  previous_close_local: number | null
}

export type SearchResult = {
  symbol: string
  name: string | null
  exchange: string | null
  type: string | null
}

export type Mover = {
  symbol: string
  name: string | null
  date: string
  close: number | null
  close_local: number
  currency: string
  change_percent: number
  volume: number
}

export type Movers = {
  date: string | null
  gainers: Mover[]
  losers: Mover[]
}

export type HeatmapTile = {
  symbol: string
  name: string | null
  close: number | null
  close_local: number
  currency: string
  change_percent: number
  volume: number
  dollar_volume: number
  /** In Heatmap.cap_currency. */
  market_cap: number | null
  /** Yahoo sector, in English; null without a profile. */
  sector: string | null
  /** English name, as in the catalog. */
  country: string | null
}

export type Heatmap = {
  date: string | null
  /** What sizes the tiles: market cap, or dollar volume while profiles are missing. */
  size_basis: 'market_cap' | 'dollar_volume'
  /** USD for the US market, EUR when the map holds another country or a sector worldwide. */
  cap_currency: string
  /** Groups on the map: sectors (one country), countries (one sector), or none (crypto). */
  group_by: 'sector' | 'country' | 'none'
  tiles: HeatmapTile[]
}

export type CompareRow = {
  symbol: string
  name: string | null
  currency: string | null
  close: number | null
  perf_1m: number | null
  perf_1y: number | null
  perf_5y: number | null
  volatility_1y: number | null
  high_52w: number | null
  low_52w: number | null
  error: string | null
}

export type Period = '1M' | '6M' | '1Y' | '5Y'

export type PerformanceSeries = {
  symbol: string
  name: string | null
  currency: string | null
  /** Change in % (EUR) since the period start, aligned on Performance.dates. */
  values: (number | null)[]
}

/** A followed stock's figures as of its last stored close (advanced table of "Ma liste"). */
export type WatchFigures = {
  symbol: string
  /** EUR, like `market_cap`. */
  close: number | null
  close_local: number | null
  country: string | null
  sector: string | null
  /** Change in % (EUR) over each period. */
  perf_1m: number | null
  perf_6m: number | null
  perf_ytd: number | null
  perf_1y: number | null
  perf_5y: number | null
  volatility_1y: number | null
  /** In the stock's currency, like `low_52w` and `target_price`. */
  high_52w: number | null
  low_52w: number | null
  market_cap: number | null
  pe: number | null
  forward_pe: number | null
  price_to_book: number | null
  /** In %; `profit_margin` and `return_on_equity` are fractions. */
  dividend_yield: number | null
  profit_margin: number | null
  return_on_equity: number | null
  average_volume: number | null
  target_price: number | null
  next_earnings: string | null
  ex_dividend: string | null
}

export type Performance = {
  period: Period
  start: string | null
  end: string | null
  dates: string[]
  series: PerformanceSeries[]
  errors: Record<string, string>
}

export type NewsArticle = {
  title: string
  url: string
  published_at: string | null
  image_url: string | null
}

export type NewsFeed = {
  id: string
  name: string
  site_url: string
  logo_url: string
  articles: NewsArticle[]
  error: string | null
  /** Language of the titles (en, fr...), null when the feed doesn't say. */
  language: string | null
  /** A newspaper, the news of one stock, or a feed the user added by its address. */
  kind: 'source' | 'stock' | 'custom'
}

export type NewsTheme =
  | 'markets'
  | 'us'
  | 'europe'
  | 'asia'
  | 'economy'
  | 'tech'
  | 'finance'
  | 'energy'
  | 'health'
  | 'crypto'

export type NewsSourceInfo = {
  id: string
  name: string
  site_url: string
  logo_url: string
  language: string
  themes: NewsTheme[]
  /** Among the 5 sources shown to visitors. */
  default: boolean
}

export type NewsCatalog = { themes: NewsTheme[]; sources: NewsSourceInfo[] }

export type CustomFeed = {
  url: string
  name: string
  site_url: string | null
  language: string | null
}

/** Empty lists: nothing chosen (every newspaper, its main feed). */
export type NewsPreferences = {
  themes: NewsTheme[]
  sources: string[]
  stocks: { symbol: string; name: string | null }[]
  feeds: CustomFeed[]
}

export type PersonalNews = {
  preferences: NewsPreferences
  /** False until a first choice is saved: the feeds are then the visitors' 5 sources. */
  personalised: boolean
  feeds: NewsFeed[]
}

export type Vix = {
  value: number
  label: string
}

/** Weights are fractions: 0.05 = 5 %. */
export type Fund = {
  exchange: string | null
  leveraged: boolean
  /** % a year. */
  expense_ratio: number | null
  /** %. */
  dividend_yield: number | null
  family: string | null
  category: string | null
  /** US dollars, US listings only. */
  total_assets: number | null
  stocks: number | null
  bonds: number | null
  sectors: { sector: string; weight: number }[]
  holdings: { symbol: string | null; name: string; weight: number }[]
}

export type InstrumentProfile = {
  is_us: boolean
  sector: string | null
  industry: string | null
  summary: string | null
  country: string | null
  website: string | null
  employees: number | null
  market_cap: number | null
  trailing_pe: number | null
  forward_pe: number | null
  enterprise_value: number | null
  price_to_book: number | null
  profit_margin: number | null
  return_on_equity: number | null
  debt_to_equity: number | null
  eps: number | null
  recommendation: string | null
  target_mean_price: number | null
  analyst_count: number | null
  dividend_yield: number | null
  week52_high: number | null
  week52_low: number | null
  average_volume: number | null
  // The close the price-dependent figures are computed at, and the day the other figures date from.
  price_date: string | null
  fundamentals_date: string | null
  // The same company on another exchange (a US depositary receipt and its home listing).
  other_listings: { symbol: string; country: string | null; currency: string | null }[]
  /** ETFs only: what the fund costs and holds. */
  fund: Fund | null
  transactions_today: number | null
  vix: Vix | null
}

export type CatalogRow = {
  symbol: string
  name: string | null
  country: string | null
  sector: string | null
  currency: string | null
  close: number | null
  change_percent: number | null
  market_cap: number | null
  /** Current close / trailing EPS; null without positive earnings or before the profile loads. */
  pe?: number | null
  /** % below the 52-week high (0 = at the high). */
  from_high?: number | null
  /** The session's volume over the average daily volume. */
  rel_volume?: number | null
  /** The session the price and change describe (each market has its own). */
  date: string | null
}

export type CatalogPage = {
  rows: CatalogRow[]
  total: number
  page: number
  page_size: number
}

export type CatalogFacets = {
  countries: string[]
  sectors: string[]
}

export type CryptoSort = 'rank' | 'change' | 'name' | 'volume'

export type CryptoRow = {
  /** By market cap, 1 = largest. */
  rank: number
  symbol: string
  name: string | null
  /** EUR. */
  close: number | null
  /** USD. */
  close_local: number
  /** Over the last complete UTC day. */
  change_percent: number | null
  /** EUR. */
  market_cap: number | null
  /** EUR traded over that day. */
  volume: number | null
  /** Stablecoin, or a wrapped or staked copy of another coin. */
  pegged: boolean
}

export type CryptoCatalog = {
  rows: CryptoRow[]
  total: number
  page: number
  page_size: number
  /** The UTC day the figures cover. */
  date: string | null
}

export type CryptoFilters = {
  q: string
  hidePegged: boolean
  sort: CryptoSort
  order: 'asc' | 'desc'
  page: number
}

export type EtfSort = 'turnover' | 'name' | 'change' | 'fee' | 'year' | 'yield'

/** One ETF on one exchange, at its last close. */
export type EtfRow = {
  symbol: string
  name: string | null
  /** Yahoo's code: see etfExchanges.ts. */
  exchange: string
  currency: string | null
  /** EUR. */
  close: number | null
  close_local: number
  change_percent: number | null
  date: string
  /** EUR traded on a usual day. */
  turnover: number | null
  /** % a year. */
  expense_ratio: number | null
  /** %. */
  dividend_yield: number | null
  /** %, in the listing's currency. */
  change_1y: number | null
  /** Multiplies or inverts the daily move of its index. */
  leveraged: boolean
}

export type EtfCatalog = { rows: EtfRow[]; total: number; page: number; page_size: number }

export type EtfFilters = {
  q: string
  exchanges: string[]
  hideLeveraged: boolean
  /** As typed, in %. */
  maxFee: string
  minYield: string
  sort: EtfSort
  order: 'asc' | 'desc'
  page: number
}

export type CatalogSort = 'change' | 'market_cap' | 'name' | 'from_high' | 'rel_volume'

export type CatalogFilters = {
  q?: string
  countries?: string[]
  sector?: string
  sort: CatalogSort
  order: 'asc' | 'desc'
  page: number
  // Pro mode's screener, as typed: market cap in billions of EUR, P/E, change in %.
  screen?: Partial<Record<string, string>>
}

// Paper trading: amounts in EUR, `price` / `fill_price` / `close_local` in the stock's currency.

export type OrderSide = 'buy' | 'sell' | 'short' | 'cover'
export type OrderType = 'market' | 'limit' | 'stop'
export type OrderStatus = 'pending' | 'filled' | 'cancelled' | 'rejected'
/** The latest orders of each status the server sends (ORDER_HISTORY_LIMIT in back/app/routers/portfolio.py). */
export const ORDERS_KEPT = 200

export type OrderInput = {
  symbol: string
  side: OrderSide
  type: OrderType
  quantity: number
  price?: number | null
  // Why the trader places it (their journal), at most 280 characters.
  note?: string | null
  // Buys only: exits placed once the buy fills, the first to fill cancels the other.
  stop_loss?: number | null
  take_profit?: number | null
}

export type Order = {
  id: number
  symbol: string
  name: string | null
  currency: string | null
  side: OrderSide
  type: OrderType
  quantity: number
  price: number | null
  status: OrderStatus
  placed_at: string
  placed_on: string
  reserved: number | null
  filled_on: string | null
  fill_price: number | null
  fill_amount: number | null
  // Simulated brokerage fee (EUR); null before fees existed or until filled.
  fee: number | null
  note: string | null
  closed_at: string | null
  reason: string | null
  stop_loss?: number | null
  take_profit?: number | null
  /** The buy whose stop-loss or target this sell is. */
  parent_id?: number | null
}

export type Position = {
  symbol: string
  name: string | null
  currency: string | null
  quantity: number
  average_cost: number
  cost: number
  close: number | null
  close_local: number | null
  date: string | null
  value: number | null
  pnl: number | null
  pnl_percent: number | null
  weight: number | null
  sector: string
  country: string
  /** Set when `close` is an intraday price (delayed up to ~15 min) rather than a daily close. */
  live_as_of: string | null
}

export type AllocationSlice = { label: string; percent: number }

/** The trader's sells, fees included: how many, how many at a gain, and the average gain and loss (%). */
export type Journal = {
  trades: number
  wins: number
  win_rate: number | null
  average_gain: number | null
  average_loss: number | null
}

/** Pro mode's calendar: an upcoming earnings or dividend date. */
export type CalendarEvent = {
  date: string
  kind: 'earnings' | 'ex_dividend' | 'dividend' | 'fed' | 'ecb' // fed, ecb: rate decisions (empty symbol)
  symbol: string
  name: string | null
  /** Held, ordered or in the user's watchlist. */
  mine: boolean
  eps_estimate: number | null
  currency?: string | null
}

export type AlertDirection = 'above' | 'below'

/** Pro mode: a price level on a stock (its currency); `triggered_on` once reached. */
export type PriceAlert = {
  id: number
  symbol: string
  name: string | null
  currency: string | null
  direction: AlertDirection
  price: number
  created_on: string
  triggered_on: string | null
}

/** One price of the market bar (Yahoo, delayed up to ~15 min), in its own currency. */
export type MacroQuote = {
  id: string
  symbol: string
  price: number
  change_percent: number | null
  as_of: string
  currency: string | null
  /** "index" covers rates, currencies and commodities too. */
  kind: 'index' | 'stock' | 'etf' | 'crypto'
  /** The page a click opens: the ETF that follows an index, otherwise the instrument itself. */
  opens: string
  /** Popular stocks, ETFs and cryptocurrencies only: full name, and a short one for the bar. */
  name: string | null
  label: string | null
}

/** The signed-in account's settings. */
/** `alert_email`: where triggered price alerts are e-mailed (null: off). */
export type Account = { pro_unlocked: boolean; alert_email?: string | null }

/** One of the simulator's portfolios; `name` is null for the first one until it is renamed. */
export type PortfolioItem = {
  id: number
  name: string | null
  initial_cash: number
  started_on: string
  /** Open to the user's AI assistants, through the MCP server. */
  mcp: boolean
}

export type Portfolio = {
  initial_cash: number
  cash: number
  reserved: number
  collateral?: number
  available: number
  positions_value: number
  total: number
  pnl: number
  pnl_percent: number
  realized: number
  fees: number
  journal: Journal
  started_on: string
  /** The index of `benchmark_percent`. */
  benchmark?: Benchmark
  benchmark_percent: number | null
  positions: Position[]
  allocation: Record<'sector' | 'country' | 'currency', AllocationSlice[]>
  /** Latest intraday price used in the valuation, if any. */
  live_as_of: string | null
}

/** Current price, delayed up to ~15 minutes (Yahoo). `price` in EUR. */
export type LiveQuote = {
  symbol: string
  price: number | null
  price_local: number
  currency: string | null
  change_percent: number | null
  as_of: string
  session_date: string
  volume?: number | null
  /** The price is one of a session still trading, not a close. */
  recent: boolean
  /** Its market trades right now, whatever price is given (see PriceMode). */
  market_open?: boolean
}

export type PortfolioHistory = {
  dates: string[]
  values: number[]
  /** The initial cash put in the index on the start day. */
  benchmark: (number | null)[]
  benchmark_key?: Benchmark
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})


/** Wait before asking again, in ms. */
const RETRY_AFTER = 1000

/** The relay in front of the server failed (a restart, a cut connection). The server's own errors
 * are JSON: asking again would not change them. */
const relayFailed = (res: Response) =>
  [502, 503, 504].includes(res.status) &&
  !res.headers.get('content-type')?.includes('application/json')

/** `fetch`, asked once more when the relay failed. Reads only: an order or a trade whose answer got
 * lost may have been saved, and must not be sent twice. */
async function fetchOnceMore(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(path, init)
  if ((init?.method ?? 'GET') !== 'GET' || !relayFailed(res)) return res
  await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER))
  return fetch(path, init)
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetchOnceMore(path, init)
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const body = (await res.json()) as { detail?: unknown }
      if (typeof body.detail === 'string') detail = body.detail
      // {code, params, message}: worded in the site's language.
      else if (body.detail && typeof body.detail === 'object') detail = coded(body.detail as Coded)
    } catch {
      // not JSON: keep the status
    }
    throw new Error(detail)
  }
  return (res.status === 204 ? undefined : res.json()) as Promise<T>
}

const enc = encodeURIComponent

/** A path whose answer follows the visitor's choice of price (profile): the last close, if asked. */
const priced = (path: string) =>
  storedPriceMode() === 'close' ? `${path}${path.includes('?') ? '&' : '?'}price=close` : path

const inPortfolio = (id: number | null, sign: '?' | '&' = '?') => (id == null ? '' : `${sign}portfolio=${id}`)

export const api = {
  search: (q: string, signal?: AbortSignal) =>
    request<SearchResult[]>(`/api/search?q=${enc(q)}`, { signal }),
  instrument: (symbol: string) => request<Quote>(priced(`/api/instruments/${enc(symbol)}`)),
  history: (symbol: string) => request<HistoryPoint[]>(priced(`/api/instruments/${enc(symbol)}/history`)),
  live: (symbol: string) => request<LiveQuote | null>(priced(`/api/instruments/${enc(symbol)}/live`)),
  chart: (symbol: string, range: ChartRange) =>
    request<Chart>(`/api/instruments/${enc(symbol)}/chart?range=${range}`),
  profile: (symbol: string) =>
    request<InstrumentProfile>(priced(`/api/instruments/${enc(symbol)}/profile`)),
  watchlist: () => request<Quote[]>(priced('/api/watchlist')),
  watchFigures: () => request<WatchFigures[]>(priced('/api/watchlist/figures')),
  follow: (symbol: string) => request<Quote>(`/api/watchlist/${enc(symbol)}`, { method: 'POST' }),
  unfollow: (symbol: string) =>
    request<void>(`/api/watchlist/${enc(symbol)}`, { method: 'DELETE' }),
  favorite: (symbol: string) =>
    request<Quote>(`/api/watchlist/${enc(symbol)}/favorite`, { method: 'POST' }),
  unfavorite: (symbol: string) =>
    request<Quote>(`/api/watchlist/${enc(symbol)}/favorite`, { method: 'DELETE' }),
  movers: () => request<Movers>(priced('/api/market/movers')),
  macro: () => request<MacroQuote[]>('/api/market/macro'),
  fx: () => request<Record<string, number>>('/api/market/fx'),
  calendar: () => request<CalendarEvent[]>('/api/calendar'),
  alerts: () => request<PriceAlert[]>('/api/alerts'),
  createAlert: (alert: { symbol: string; direction: AlertDirection; price: number }) =>
    request<PriceAlert>('/api/alerts', json(alert)),
  deleteAlert: (id: number) => request<void>(`/api/alerts/${id}`, { method: 'DELETE' }),
  heatmap: (limit = 100, market?: { kind: 'country' | 'sector'; value: string }) =>
    request<Heatmap>(
      priced(
        `/api/market/heatmap?limit=${limit}` + (market ? `&${market.kind}=${enc(market.value)}` : ''),
      ),
    ),
  compare: (symbols: string[]) =>
    request<CompareRow[]>(priced(`/api/compare?symbols=${enc(symbols.join(','))}`)),
  compareFigures: (symbols: string[]) =>
    request<WatchFigures[]>(priced(`/api/compare/figures?symbols=${enc(symbols.join(','))}`)),
  /** `whole`: the stored history before the period too, counted from the same day. */
  performance: (symbols: string[], period: Period, whole = false) =>
    request<Performance>(
      priced(`/api/performance?symbols=${enc(symbols.join(','))}&period=${period}${whole ? '&whole=true' : ''}`),
    ),
  news: (limit: number) => request<NewsFeed[]>(`/api/news?limit=${limit}`),
  stockNews: (symbol: string) => request<NewsArticle[]>(`/api/news/stock/${encodeURIComponent(symbol)}`),
  newsCatalog: () => request<NewsCatalog>('/api/news/catalog'),
  myNews: (limit: number) => request<PersonalNews>(`/api/news/mine?limit=${limit}`),
  saveNewsPreferences: (preferences: NewsPreferences) =>
    request<NewsPreferences>('/api/news/preferences', {
      ...json({
        themes: preferences.themes,
        sources: preferences.sources,
        symbols: preferences.stocks.map((s) => s.symbol),
        feeds: preferences.feeds,
      }),
      method: 'PUT',
    }),
  checkFeed: (url: string) => request<CustomFeed>('/api/news/feeds/check', json({ url })),
  portfolios: () => request<PortfolioItem[]>('/api/portfolios'),
  createPortfolio: (p: { name: string; initial_cash: number; mcp: boolean }) =>
    request<PortfolioItem>('/api/portfolios', json(p)),
  changePortfolio: (id: number, change: { name?: string; mcp?: boolean }) =>
    request<PortfolioItem>(`/api/portfolios/${id}`, { ...json(change), method: 'PATCH' }),
  deletePortfolio: (id: number) => request<void>(`/api/portfolios/${id}`, { method: 'DELETE' }),
  // `id`: which portfolio, null for the first one.
  portfolio: (benchmark: Benchmark = 'sp500', id: number | null = null) =>
    request<Portfolio>(priced(`/api/portfolio?benchmark=${benchmark}${inPortfolio(id, '&')}`)),
  portfolioHistory: (benchmark: Benchmark = 'sp500', id: number | null = null) =>
    request<PortfolioHistory>(priced(`/api/portfolio/history?benchmark=${benchmark}${inPortfolio(id, '&')}`)),
  orders: (id: number | null = null) => request<Order[]>(`/api/portfolio/orders${inPortfolio(id)}`),
  placeOrder: (order: OrderInput, id: number | null = null) =>
    request<Order>(`/api/portfolio/orders${inPortfolio(id)}`, json(order)),
  cancelOrder: (id: number) => request<Order>(`/api/portfolio/orders/${id}`, { method: 'DELETE' }),
  resetPortfolio: (id: number | null = null) =>
    request<Portfolio>(priced(`/api/portfolio/reset${inPortfolio(id)}`), { method: 'POST' }),
  account: () => request<Account>('/api/profile'),
  unlockPro: (answers: Record<string, string>) =>
    request<Account>('/api/profile/pro', json({ answers })),
  setAlertEmail: (enabled: boolean) =>
    request<Account>('/api/profile/alert-email', { ...json({ enabled }), method: 'PUT' }),
  catalogFacets: () => request<CatalogFacets>('/api/catalog/facets'),
  etfExchanges: () => request<{ exchange: string; count: number }[]>('/api/catalog/etf/exchanges'),
  etfCatalog: (f: EtfFilters) => {
    const params = new URLSearchParams()
    if (f.q) params.set('q', f.q)
    for (const e of f.exchanges) params.append('exchange', e)
    if (f.hideLeveraged) params.set('hide_leveraged', 'true')
    for (const [key, typed] of [['max_fee', f.maxFee], ['min_yield', f.minYield]]) {
      const n = Number(typed.replace(',', '.'))
      if (typed && Number.isFinite(n) && n >= 0) params.set(key, String(n))
    }
    params.set('sort', f.sort)
    params.set('order', f.order)
    params.set('page', String(f.page))
    return request<EtfCatalog>(`/api/catalog/etf?${params.toString()}`)
  },
  cryptoCatalog: (f: CryptoFilters) => {
    const params = new URLSearchParams()
    if (f.q) params.set('q', f.q)
    if (f.hidePegged) params.set('hide_pegged', 'true')
    params.set('sort', f.sort)
    params.set('order', f.order)
    params.set('page', String(f.page))
    return request<CryptoCatalog>(`/api/catalog/crypto?${params.toString()}`)
  },
  catalog: (filters: CatalogFilters) => {
    const params = new URLSearchParams()
    if (filters.q) params.set('q', filters.q)
    for (const c of filters.countries ?? []) params.append('country', c)
    if (filters.sector) params.set('sector', filters.sector)
    for (const [k, v] of Object.entries(filters.screen ?? {})) {
      const n = Number(v?.replace(',', '.'))
      if (v && Number.isFinite(n)) params.set(k, String(k.endsWith('_cap') ? n * 1e9 : n))
    }
    params.set('sort', filters.sort)
    params.set('order', filters.order)
    params.set('page', String(filters.page))
    return request<CatalogPage>(priced(`/api/catalog?${params.toString()}`))
  },
}

// Real accounts: what the user traded at their broker (TradeHelper places no order).
export type AccountKind = 'pea' | 'cto' | 'crypto'
export type RealAccount = { id: number; kind: AccountKind; name: string; trades: number }
export type RealTradeKind = 'buy' | 'sell' | 'dividend' | 'bonus'
export type RealTrade = {
  id: number
  account_id: number
  symbol: string
  name: string | null
  kind: RealTradeKind
  traded_at: string
  quantity: number
  price: number | null
  price_currency: string | null
  amount: number
  fee: number
  tax: number
  note: string | null
  source: string
  stop: number | null
  target: number | null
}
export type RealTradeIn = {
  symbol: string
  kind: RealTradeKind
  date: string
  quantity?: number
  price?: number
  amount?: number
  fee?: number
  tax?: number
  note?: string
  stop?: number
  target?: number
}
export type RealSummary = {
  positions: Position[]
  value: number
  cost: number
  unrealized: number
  realized: number
  dividends: number
  fees: number
  taxes: number
  plans: Record<string, TradePlan>
  journal: RealJournal
  closed: { symbol: string; day: string; gain: number; percent: number | null; stop_kept: boolean | null }[]
}
export type RealJournal = {
  trades: number
  wins: number
  win_rate: number | null
  average_gain: number | null
  average_loss: number | null
  payoff: number | null
  worst: number | null
  stops: number
  stops_kept: number
}
// The plan of the latest buy of a held stock, prices in its currency.
export type TradePlan = {
  stop: number | null
  target: number | null
  currency: string | null
  note: string | null
  date: string
}

const send = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})
const accountQuery = (account: number | null) => (account == null ? '' : `?account=${account}`)

/** Risk of the current positions, replayed over the last year with today's weights. */
export type PortfolioRisk = {
  sessions: number
  volatility: number | null
  annual_return: number | null
  sharpe: number | null
  beta: number | null
  max_drawdown: number | null
  pairs: { a: string; b: string; correlation: number }[]
  currencies: Record<string, number>
  /** The benchmark over the same sessions. */
  market: Partial<Record<'volatility' | 'annual_return' | 'sharpe' | 'max_drawdown', number | null>>
  benchmark: Benchmark
}

/** Indices the real portfolio can be compared with (S&P 500 by default). */
export const BENCHMARKS = { sp500: 'S&P 500', nasdaq: 'Nasdaq', msci_world: 'MSCI World', cac40: 'CAC 40', msci_emu: 'MSCI EMU' } as const
export type Benchmark = keyof typeof BENCHMARKS

/** Realized gains and dividends of one calendar year in one kind of account (EUR). */
export type TaxYear = {
  year: number
  kind: AccountKind
  gains: number
  losses: number
  net: number
  sales: number
  dividends: number
  withheld: number
}

export const realApi = {
  accounts: () => request<RealAccount[]>('/api/accounts'),
  createAccount: (a: { kind: AccountKind; name: string }) => request<RealAccount>('/api/accounts', send('POST', a)),
  deleteAccount: (id: number) => request<void>(`/api/accounts/${id}`, send('DELETE')),
  summary: (account: number | null) => request<RealSummary>(priced(`/api/accounts/summary${accountQuery(account)}`)),
  trades: (account: number | null) => request<RealTrade[]>(`/api/accounts/trades${accountQuery(account)}`),
  tax: () => request<TaxYear[]>('/api/accounts/tax'),
  history: (account: number | null, benchmark: Benchmark) =>
    request<PortfolioHistory>(priced(`/api/accounts/history${accountQuery(account)}${account == null ? '?' : '&'}benchmark=${benchmark}`)),
  risk: (account: number | null, benchmark: Benchmark) =>
    request<PortfolioRisk>(`/api/accounts/risk${accountQuery(account)}${account == null ? '?' : '&'}benchmark=${benchmark}`),
  addTrade: (account: number, trade: RealTradeIn) =>
    request<RealTrade>(`/api/accounts/${account}/trades`, send('POST', trade)),
  deleteTrade: (id: number) => request<void>(`/api/accounts/trades/${id}`, send('DELETE')),
  importTradeRepublic: (account: number, content: string) =>
    request<ImportResult>(`/api/accounts/${account}/import/traderepublic`, send('POST', { content })),
}
export type ImportResult = { imported: number; duplicates: number; ignored: number; unresolved: string[] }

export type MarketStructure = {
  breadth: { date: string | null; advancing: number; declining: number; unchanged: number }
  sectors: { sector: string; etf: string; changes: Record<'1w' | '1m' | '3m', number | null> }[]
}
export const marketStructure = () => request<MarketStructure>(priced('/api/market/structure'))
