import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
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

/**
 * "Ma liste" in advanced mode. The stock and the row's buttons stay in place while the figures
 * scroll between them; each column can be sorted, reduced to a strip, or closed from its title.
 */
export function WatchTable({ rows, columns, onColumn, sort, onSort, ...actions }: Props) {
  const t = useT()
  const shown = COLUMNS.map((id) => ({ id, state: columnState(columns, id) })).filter((c) => c.state !== 'hidden')
  // The page says once the session most rows describe; a row from another one says its own.
  const session = mostCommonDate(rows.map((r) => r.quote.date))
  const head = useRef<HTMLTableRowElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  // Which sides hide columns: their edge fades instead of cutting a figure.
  const [hidden, setHidden] = useState('')

  function measure() {
    const el = frame.current
    if (!el) return
    const left = el.scrollLeft > 1
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    setHidden(`${left ? ' more-left' : ''}${right ? ' more-right' : ''}`)
  }

  useEffect(() => {
    const el = frame.current
    if (!el) return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    return () => observer.disconnect()
  }, [])

  /** The button just used disappears with its column's state: the keyboard goes on from the same place. */
  function change(id: ColumnId, state: ColumnState) {
    onColumn(id, state)
    setTimeout(() => {
      const title = head.current?.querySelector(`[data-column="${state === 'hidden' ? 'name' : id}"]`)
      title?.querySelector<HTMLElement>('.sort-header, button')?.focus({ preventScroll: true })
    })
  }

  return (
    <div
      ref={frame}
      className={`table-wrap watch-wrap${hidden}`}
      style={{ '--shown': shown.filter((c) => c.state === 'shown').length } as CSSProperties}
      onScroll={measure}
    >
      <table className="data follow-table watch-table">
        <thead>
          <tr ref={head}>
            <th className="watch-star">
              <span className="sr-only">{t.quoteTable.favorite}</span>
            </th>
            <th data-column="name" className="left watch-stock" aria-sort={ariaSort(sort, 'name')}>
              <SortHeader by="name" label={t.quoteTable.stock} sort={sort} onSort={onSort} />
            </th>
            {shown.map(({ id, state }) => {
              const { short, full } = t.watchTable.columns[id]
              if (state === 'reduced') {
                return (
                  <th key={id} data-column={id} className="watch-reduced">
                    <button
                      type="button"
                      title={t.watchTable.expand(full)}
                      aria-label={t.watchTable.expand(full)}
                      onClick={() => change(id, 'shown')}
                    >
                      <span>{short}</span>
                    </button>
                  </th>
                )
              }
              return (
                <th key={id} data-column={id} className={LEFT.includes(id) ? 'left' : undefined} aria-sort={ariaSort(sort, id)}>
                  <span className="watch-tools">
                    <button type="button" title={t.watchTable.reduce(full)} aria-label={t.watchTable.reduce(full)} onClick={() => change(id, 'reduced')}>
                      –
                    </button>
                    <button type="button" title={t.watchTable.close(full)} aria-label={t.watchTable.close(full)} onClick={() => change(id, 'hidden')}>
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
