import type { CompareRow, WatchFigures } from './api'
import { type ColumnGroup, type ColumnId, rowOf, type WatchRow } from './watchTable'

/** The advanced comparison: one block per theme. The high and low come from the comparison itself. */
export type SheetLine = ColumnId | 'high' | 'low'
export const SHEET: { group: ColumnGroup; lines: SheetLine[] }[] = [
  { group: 'performance', lines: ['perf_1m', 'perf_6m', 'perf_ytd', 'perf_1y', 'perf_5y'] },
  { group: 'company', lines: ['price', 'local', 'cap', 'sector', 'country'] },
  { group: 'dates', lines: ['target', 'earnings', 'ex_dividend'] },
  { group: 'risk', lines: ['range', 'high', 'low', 'from_high', 'from_low', 'volatility'] },
  { group: 'valuation', lines: ['pe', 'forward_pe', 'price_to_book', 'dividend', 'margin', 'roe'] },
]

/** The best of a line, only where one stock really does better: its performance. A ratio or a
 * volatility says something else about a stock, not that it is a better one. */
export function best(values: (number | null | undefined)[]): number | null {
  const known = values.filter((v): v is number => v != null)
  return known.length < 2 ? null : Math.max(...known)
}

/** A compared stock with every figure of the advanced table; what the comparison already gives
 * stays there when the other figures are missing. */
export function sheetRow(r: CompareRow, f: WatchFigures | undefined): WatchRow {
  const row = rowOf(
    {
      symbol: r.symbol,
      name: r.name,
      exchange: null,
      currency: r.currency,
      date: null,
      close: r.close,
      close_local: f?.close_local ?? null,
      change_percent: null,
      volume: null,
      followed: false,
      favorite: false,
    },
    f,
  )
  // The extremes are the comparison's, in euros: the gaps below them are measured from the same ones.
  const gap = (from: number | null) => (r.close != null && from ? (r.close / from - 1) * 100 : null)
  return {
    ...row,
    values: {
      ...row.values,
      perf_1m: r.perf_1m,
      perf_1y: r.perf_1y,
      perf_5y: r.perf_5y,
      volatility: r.volatility_1y,
      range: yearPosition(r),
      from_high: gap(r.high_52w),
      from_low: gap(r.low_52w),
    },
  }
}

/** Where the last close stands between the year's low (0) and high (100). */
export function yearPosition(r: CompareRow): number | null {
  const { close, low_52w: low, high_52w: high } = r
  if (close == null || low == null || high == null || high <= low) return null
  return Math.min(100, Math.max(0, ((close - low) / (high - low)) * 100))
}

/** The blocks without the lines no stock has anything for (an ETF has no earnings date, a crypto
 * no P/E): a row of dashes tells nothing. */
export function filledSheet(stocks: { r: CompareRow; row: WatchRow }[]): typeof SHEET {
  const valueOf = (line: SheetLine, { r, row }: { r: CompareRow; row: WatchRow }) =>
    line === 'high' ? r.high_52w : line === 'low' ? r.low_52w : row.values[line]
  return SHEET.map(({ group, lines }) => ({
    group,
    lines: lines.filter((line) => stocks.some((s) => valueOf(line, s) != null)),
  })).filter(({ lines }) => lines.length > 0)
}
