import { formatDate, formatEur, formatNumber } from '../format'

/** Values a coded API error carries (numbers, ISO dates), formatted in the current language. */
export type Params = Record<string, unknown>

export const num = (v: unknown) => formatNumber(Number(v))
export const eur = (v: unknown) => formatEur(Number(v))
export const day = (v: unknown) => formatDate(String(v))
