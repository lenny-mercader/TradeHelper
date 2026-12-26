import { formatCompact } from '../format'
import { currentLocale, intlTag } from '../i18n/locale'

/** Prices that grew at least this many times: on a plain axis the first years are a flat line. */
const LOG_FROM = 10

/** Whether these prices read better on a logarithmic axis (equal moves in % look equal). */
export function readsBetterInLog(values: Iterable<number>): boolean {
  let low = Infinity
  let high = 0
  for (const v of values) {
    if (!(v > 0)) continue
    if (v < low) low = v
    if (v > high) high = v
  }
  return high >= low * LOG_FROM
}

/** Decimals of a price: cents, more for small ones (0.0503, 0.00000318). */
export function priceDecimals(price: number): number {
  const p = Math.abs(price)
  if (!p || p >= 10) return 2
  if (p >= 1) return 3
  return Math.min(12, Math.floor(-Math.log10(p)) + 4)
}

/** The fewest decimals that tell these axis marks apart and write them exactly. */
export function markDecimals(marks: readonly number[]): number {
  const sorted = [...new Set(marks)].sort((a, b) => a - b)
  let gap = Infinity
  for (let i = 1; i < sorted.length; i++) gap = Math.min(gap, sorted[i] - sorted[i - 1])
  if (!Number.isFinite(gap) || gap <= 0) return priceDecimals(sorted[0] ?? 0)
  for (let d = 0; d < 12; d++) {
    if (sorted.every((v) => Math.abs(v - Number(v.toFixed(d))) < gap / 50)) return d
  }
  return 12
}

const fixed = (decimals: number, options: Intl.NumberFormatOptions = {}) =>
  new Intl.NumberFormat(intlTag(), { ...options, minimumFractionDigits: decimals, maximumFractionDigits: decimals })

/** Axis marks as plain numbers in the site's language, all with the same decimals. */
export function numberMarks(marks: readonly number[]): string[] {
  if (Math.max(...marks.map(Math.abs)) >= 1e7) return marks.map((v) => formatCompact(v)) // volumes
  const f = fixed(markDecimals(marks))
  return marks.map((v) => f.format(v))
}

/** Axis marks as amounts in a currency. */
export function moneyMarks(marks: readonly number[], currency: string | null): string[] {
  if (!currency) return numberMarks(marks)
  try {
    const f = fixed(markDecimals(marks), { style: 'currency', currency })
    return marks.map((v) => f.format(v))
  } catch {
    return numberMarks(marks) // not a currency code
  }
}

/** Axis marks as signed changes: "+20 %". */
export function percentMarks(marks: readonly number[]): string[] {
  const f = fixed(markDecimals(marks))
  const sign = ['fr', 'ru'].includes(currentLocale()) ? ' %' : '%'
  return marks.map((v) => `${v > 0 ? '+' : ''}${f.format(v || 0)}${sign}`)
}
