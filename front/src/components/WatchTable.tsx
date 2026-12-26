import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { countryLabel } from '../countryGroups'
import {
  formatCompactLocal,
  formatDate,
  formatEur,
  formatLocal,
  formatPercent,
  formatRatio,
  formatVolume,
  mostCommonDate,
  trendClass,
} from '../format'
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import { sectorLabel } from '../sectors'
import {
  ariaSort,
  type ColumnId,
  COLUMNS,
  columnState,
  type ColumnState,
  type ColumnStates,
  type Sort,
  type SortKey,
  type WatchRow,
} from '../watchTable'
import { CompareToggle } from './QuickActions'
import { SortHeader } from './SortHeader'
import { RemoveButton, type RowActions, StarButton } from './WatchRowActions'

type Props = {
  rows: WatchRow[]
  columns: ColumnStates
  onColumn: (id: ColumnId, state: ColumnState) => void
  sort: Sort
  onSort: (by: SortKey) => void
} & RowActions

const DASH = '—'
const decimal = (v: number, digits: number) =>
  v.toLocaleString(intlTag(), { minimumFractionDigits: digits, maximumFractionDigits: digits })

const LEFT: ColumnId[] = ['sector', 'country']
const TREND: ColumnId[] = ['perf_1m', 'perf_6m', 'perf_ytd', 'perf_1y', 'perf_5y', 'target']

function cell(id: ColumnId, { quote, values }: WatchRow): ReactNode {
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
      return <span className={v >= 2 ? 'up' : undefined}>{decimal(v, 1)}×</span>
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

/**
 * "Ma liste" in advanced mode. The stock and the row's buttons stay in place while the figures
 * scroll between them; each column can be sorted, reduced to a strip, or closed from its title.
 */
export function WatchTable({ rows, columns, onColumn, sort, onSort, ...actions }: Props) {
  const t = useT()
  const shown = COLUMNS.map((id) => ({ id, state: columnState(columns, id) })).filter((c) => c.state !== 'hidden')
  // The session most rows describe is said once; a row from another one says its own.
  const session = mostCommonDate(rows.map((r) => r.quote.date))

  return (
    <div className="table-wrap watch-wrap">
      <table className="data follow-table watch-table">
        <thead>
          <tr>
            <th className="watch-star">
              <span className="sr-only">{t.quoteTable.favorite}</span>
            </th>
            <th className="left watch-stock" aria-sort={ariaSort(sort, 'name')}>
              <SortHeader by="name" label={t.quoteTable.stock} sort={sort} onSort={onSort} />
              {session && (
                <span className="follow-session">
                  {t.quoteTable.session} : {formatDate(session)}
                </span>
              )}
            </th>
            {shown.map(({ id, state }) => {
              const { short, full } = t.watchTable.columns[id]
              if (state === 'reduced') {
                return (
                  <th key={id} className="watch-reduced">
                    <button
                      type="button"
                      title={t.watchTable.expand(full)}
                      aria-label={t.watchTable.expand(full)}
                      onClick={() => onColumn(id, 'shown')}
                    >
                      <span>{short}</span>
                    </button>
                  </th>
                )
              }
              return (
                <th key={id} className={LEFT.includes(id) ? 'left' : undefined} aria-sort={ariaSort(sort, id)}>
                  <span className="watch-tools">
                    <button type="button" title={t.watchTable.reduce(full)} aria-label={t.watchTable.reduce(full)} onClick={() => onColumn(id, 'reduced')}>
                      –
                    </button>
                    <button type="button" title={t.watchTable.close(full)} aria-label={t.watchTable.close(full)} onClick={() => onColumn(id, 'hidden')}>
                      ×
                    </button>
                  </span>
                  <SortHeader by={id} label={short} title={full} sort={sort} onSort={onSort} />
                </th>
              )
            })}
            <th className="watch-actions">
              <span className="sr-only">
                {t.quoteTable.compare}, {t.quoteTable.remove}
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const q = row.quote
            return (
              <tr key={q.symbol}>
                <td className="watch-star">
                  <StarButton quote={q} {...actions} />
                </td>
                <td className="instrument-cell watch-stock">
                  <Link to={`/stock/${encodeURIComponent(q.symbol)}`}>
                    <span className="symbol">{q.symbol}</span>
                    <span className="name muted" title={q.name ?? undefined}>
                      {q.name ?? ''}
                    </span>
                  </Link>
                </td>
                {shown.map(({ id, state }) =>
                  state === 'reduced' ? (
                    <td key={id} className="watch-reduced" />
                  ) : (
                    <td key={id} className={LEFT.includes(id) ? 'left' : undefined}>
                      {cell(id, row)}
                      {id === 'price' && q.date && q.date !== session && (
                        <span className="row-date muted">{formatDate(q.date)}</span>
                      )}
                    </td>
                  ),
                )}
                <td className="watch-actions remove-cell">
                  <span className="row-actions">
                    <CompareToggle symbol={q.symbol} />
                    <RemoveButton symbol={q.symbol} onRemove={actions.onRemove} />
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
