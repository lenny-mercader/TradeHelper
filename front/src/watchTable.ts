import type { Quote, WatchFigures } from './api'
import { intlTag } from './i18n/locale'

/** The advanced table of "Ma liste": its columns, and how rows are built, filtered and sorted. */

export const COLUMN_GROUPS = {
  price: ['price', 'change', 'local', 'volume', 'rel_volume'],
  performance: ['perf_1m', 'perf_6m', 'perf_ytd', 'perf_1y', 'perf_5y'],
  risk: ['range', 'from_high', 'from_low', 'volatility'],
  company: ['sector', 'country', 'cap'],
  valuation: ['pe', 'forward_pe', 'price_to_book', 'dividend', 'margin', 'roe'],
  dates: ['target', 'earnings', 'ex_dividend'],
} as const
export type ColumnGroup = keyof typeof COLUMN_GROUPS
export type ColumnId = (typeof COLUMN_GROUPS)[ColumnGroup][number]
export const COLUMNS = Object.values(COLUMN_GROUPS).flat() as ColumnId[]

/** Shown whole, reduced to a thin strip that a click opens again, or closed. */
export type ColumnState = 'shown' | 'reduced' | 'hidden'
export type ColumnStates = Partial<Record<ColumnId, ColumnState>>

const HIDDEN_AT_FIRST: ColumnId[] = [
  'local', 'volume', 'perf_6m', 'perf_5y', 'from_low', 'country', 'forward_pe', 'price_to_book', 'margin', 'roe', 'target', 'ex_dividend',
]

export const columnState = (states: ColumnStates, id: ColumnId): ColumnState =>
  states[id] ?? (HIDDEN_AT_FIRST.includes(id) ? 'hidden' : 'shown')

export type WatchRow = {
  quote: Quote
  /** What each column sorts and filters on: numbers, or text. */
  values: Partial<Record<ColumnId, number | string | null>>
}

/** Below this many shares a day, one order is "100 times the usual volume" (as in the catalogue). */
const MIN_AVERAGE_VOLUME = 50_000

/**
 * A stock's row. The figures date from its last stored close: those that move with the price are
 * brought to the delayed price shown on the same line, so the line agrees with itself.
 */
export function rowOf(quote: Quote, f: WatchFigures | undefined): WatchRow {
  const live = quote.close_local
  const euro = quote.close && f?.close ? quote.close / f.close : 1
  const local = live && f?.close_local ? live / f.close_local : 1
  const times = (v: number | null | undefined, factor: number) => (v == null ? null : v * factor)
  const perf = (v: number | null | undefined) => (v == null ? null : ((1 + v / 100) * euro - 1) * 100)
  // Today's price can be a new high or low: the stored range then stretches to it.
  const high = live && f?.high_52w ? Math.max(f.high_52w, live) : null
  const low = live && f?.low_52w ? Math.min(f.low_52w, live) : null
  const usual = f?.average_volume ?? 0
  return {
    quote,
    values: {
      price: quote.close,
      change: quote.change_percent,
      local: live,
      volume: quote.volume,
      rel_volume: quote.volume != null && usual >= MIN_AVERAGE_VOLUME ? quote.volume / usual : null,
      perf_1m: perf(f?.perf_1m),
      perf_6m: perf(f?.perf_6m),
      perf_ytd: perf(f?.perf_ytd),
      perf_1y: perf(f?.perf_1y),
      perf_5y: perf(f?.perf_5y),
      range: live && high && low && high > low ? ((live - low) / (high - low)) * 100 : null,
      from_high: live && high ? (live / high - 1) * 100 : null,
      from_low: live && low ? (live / low - 1) * 100 : null,
      volatility: f?.volatility_1y ?? null,
      sector: f?.sector ?? null,
      country: f?.country ?? null,
      cap: times(f?.market_cap, euro),
      pe: times(f?.pe, local),
      forward_pe: times(f?.forward_pe, local),
      price_to_book: times(f?.price_to_book, local),
      dividend: times(f?.dividend_yield, 1 / local),
      margin: times(f?.profit_margin, 100),
      roe: times(f?.return_on_equity, 100),
      target: live && f?.target_price ? (f.target_price / live - 1) * 100 : null,
      earnings: f?.next_earnings ?? null,
      ex_dividend: f?.ex_dividend ?? null,
    },
  }
}

/** Bounds on a column, as typed. Market cap in billions of EUR. */
export const RANGE_FILTERS = ['change', 'perf_1m', 'perf_1y', 'volatility', 'cap', 'pe', 'dividend'] as const
export type RangeFilter = (typeof RANGE_FILTERS)[number]
export type Filters = {
  q: string
  favorites: boolean
  countries: string[]
  sector: string
  /** Within this many % of the 52-week high. */
  nearHigh: string
  /** At least this many times the usual volume. */
  minRelVolume: string
  min: Partial<Record<RangeFilter, string>>
  max: Partial<Record<RangeFilter, string>>
}

export function readFilters(params: URLSearchParams): Filters {
  const bounds = (side: 'min' | 'max') =>
    Object.fromEntries(
      RANGE_FILTERS.map((id) => [id, params.get(`${side}_${id}`)] as const).filter(([, v]) => v),
    ) as Partial<Record<RangeFilter, string>>
  return {
    q: params.get('q') ?? '',
    favorites: params.get('favorites') === '1',
    countries: params.getAll('country'),
    sector: params.get('sector') ?? '',
    nearHigh: params.get('near_high') ?? '',
    minRelVolume: params.get('min_rel_volume') ?? '',
    min: bounds('min'),
    max: bounds('max'),
  }
}

export function writeFilters(f: Filters): URLSearchParams {
  const params = new URLSearchParams()
  if (f.q) params.set('q', f.q)
  if (f.favorites) params.set('favorites', '1')
  for (const c of f.countries) params.append('country', c)
  if (f.sector) params.set('sector', f.sector)
  if (f.nearHigh) params.set('near_high', f.nearHigh)
  if (f.minRelVolume) params.set('min_rel_volume', f.minRelVolume)
  for (const id of RANGE_FILTERS) {
    if (f.min[id]) params.set(`min_${id}`, f.min[id])
    if (f.max[id]) params.set(`max_${id}`, f.max[id])
  }
  return params
}

/** How many criteria are set: a column's two bounds count once, and so do several countries. */
export const countFilters = (f: Filters) =>
  [f.q, f.favorites, f.countries.length, f.sector, f.nearHigh, f.minRelVolume].filter(Boolean).length +
  RANGE_FILTERS.filter((id) => f.min[id] || f.max[id]).length

const bound = (typed: string | undefined) => {
  const n = typed ? Number(typed) : NaN
  return Number.isFinite(n) ? n : null
}

/** A stock without the figure asked about is left out, as in the catalogue. */
export function matches({ quote, values }: WatchRow, f: Filters): boolean {
  const text = f.q.trim().toLowerCase()
  if (text && !`${quote.symbol} ${quote.name ?? ''}`.toLowerCase().includes(text)) return false
  if (f.favorites && !quote.favorite) return false
  if (f.countries.length && !f.countries.includes(String(values.country))) return false
  if (f.sector && values.sector !== f.sector) return false
  const within = (value: number | string | null | undefined, min: number | null, max: number | null) =>
    (min === null && max === null) ||
    (typeof value === 'number' && (min === null || value >= min) && (max === null || value <= max))
  const near = bound(f.nearHigh)
  return (
    within(values.from_high, near === null ? null : -near, null) &&
    within(values.rel_volume, bound(f.minRelVolume), null) &&
    RANGE_FILTERS.every((id) => {
      const value = values[id]
      return within(
        id === 'cap' && typeof value === 'number' ? value / 1e9 : value,
        bound(f.min[id]),
        bound(f.max[id]),
      )
    })
  )
}

export type SortKey = 'name' | ColumnId
export type Sort = { by: SortKey; order: 'asc' | 'desc' }

/** Names, words and dates from the first; figures from the largest. */
const ASCENDING_FIRST: SortKey[] = ['name', 'sector', 'country', 'earnings', 'ex_dividend']

export const nextSort = (sort: Sort, by: SortKey): Sort =>
  sort.by === by
    ? { by, order: sort.order === 'asc' ? 'desc' : 'asc' }
    : { by, order: ASCENDING_FIRST.includes(by) ? 'asc' : 'desc' }

/** `label` gives the words shown (translated); stocks without the figure stay last either way. */
export function sortRows(rows: WatchRow[], sort: Sort, label: (row: WatchRow, by: SortKey) => string): WatchRow[] {
  const sign = sort.order === 'asc' ? 1 : -1
  const words = new Intl.Collator(intlTag(), { sensitivity: 'base', numeric: true })
  const byWords = sort.by === 'name' || sort.by === 'sector' || sort.by === 'country'
  const value = (row: WatchRow) => (sort.by === 'name' ? '' : (row.values[sort.by] ?? null))
  return [...rows].sort((a, b) => {
    const [x, y] = [value(a), value(b)]
    if (x === null || y === null) return Number(x === null) - Number(y === null)
    const order = byWords
      ? words.compare(label(a, sort.by), label(b, sort.by))
      : typeof x === 'number' && typeof y === 'number'
        ? x - y
        : String(x) < String(y) ? -1 : Number(String(x) > String(y))
    return order * sign || words.compare(a.quote.symbol, b.quote.symbol)
  })
}

export const ariaSort = (sort: Sort, by: SortKey) =>
  sort.by !== by ? 'none' : sort.order === 'asc' ? 'ascending' : 'descending'
