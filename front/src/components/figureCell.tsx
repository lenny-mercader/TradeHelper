import type { ReactNode } from 'react'
import { countryLabel } from '../countryGroups'
import {
  formatCompactLocal,
  formatDate,
  formatEur,
  formatLocal,
  formatPercent,
  formatRatio,
  formatVolume,
  trendClass,
} from '../format'
import { intlTag } from '../i18n/locale'
import { sectorLabel } from '../sectors'
import type { ColumnId, WatchRow } from '../watchTable'

const DASH = '—'
const decimal = (v: number, digits: number) =>
  v.toLocaleString(intlTag(), { minimumFractionDigits: digits, maximumFractionDigits: digits })

const TREND: ColumnId[] = ['perf_1m', 'perf_6m', 'perf_ytd', 'perf_1y', 'perf_5y', 'target']

/** One figure of a stock, written the way its column calls for. */
export function figureCell(id: ColumnId, { quote, values }: WatchRow): ReactNode {
  const v = values[id]
  if (v == null) return <span className="muted">{DASH}</span>
  if (typeof v === 'string') return id === 'sector' ? sectorLabel(v) : id === 'country' ? countryLabel(v) : formatDate(v)
  if (TREND.includes(id)) return <span className={trendClass(v)}>{formatPercent(v)}</span>
  switch (id) {
    case 'price':
      return formatEur(v)
    case 'change':
      return <span className={`book-gain ${trendClass(v)}`}>{formatPercent(v)}</span>
    case 'local':
      return formatLocal(v, quote.currency)
    case 'volume':
      return formatVolume(v)
    case 'rel_volume':
      return <span className={v >= 2 ? 'up' : undefined}>{v > 0 && v < 0.05 ? `< ${decimal(0.1, 1)}` : decimal(v, 1)}×</span>
    case 'cap':
      return formatCompactLocal(v, 'EUR')
    case 'range':
      return (
        <span className="watch-range" role="img" aria-label={`${Math.round(v)} %`} title={`${Math.round(v)} %`}>
          <span style={{ left: `${v}%` }} />
        </span>
      )
    case 'from_high':
    case 'from_low':
      return formatPercent(v)
    case 'pe':
    case 'forward_pe':
      return decimal(v, 1)
    case 'price_to_book':
      return decimal(v, 2)
    default:
      return formatRatio(v)
  }
}
