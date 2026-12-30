import { Link } from 'react-router'
import type { Quote } from '../api'
import { formatDate, formatEur, formatPercent, trendClass } from '../format'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useT } from '../i18n/context'
import { ariaSort, type Sort, type SortKey } from '../watchTable'
import { CompareToggle } from './QuickActions'
import { SortHeader } from './SortHeader'
import { RemoveButton, type RowActions, StarButton } from './WatchRowActions'

type Props = {
  quotes: Quote[]
  sort: Sort
  onSort: (by: SortKey) => void
} & RowActions

/** "Ma liste" in simple mode: the company, its price and its change. See WatchTable for the other. */
export function QuoteTable({ quotes, sort, onSort, ...actions }: Props) {
  const t = useT()
  const phone = useMediaQuery('(max-width: 767px)')
  // The session has its own line so the name and price columns stay sortable at any width.
  const sessions = new Set(quotes.map((q) => q.date))
  const session = sessions.size === 1 ? quotes[0]?.date : null

  return (
    <div className="table-wrap">
      <table className="data follow-table quote-table">
        {session && (
          <caption className="follow-session">
            {t.quoteTable.session} · <time dateTime={session}>{formatDate(session)}</time>
          </caption>
        )}
        <thead>
          <tr>
            <th>
              <span className="sr-only">{t.quoteTable.favorite}</span>
            </th>
            <th className="left" aria-sort={ariaSort(sort, 'name')}>
              <SortHeader by="name" label={t.quoteTable.stock} sort={sort} onSort={onSort} />
            </th>
            <th aria-sort={ariaSort(sort, phone && sort.by === 'change' ? 'change' : 'price')}>
              <SortHeader by="price" label={t.quoteTable.price} sort={sort} onSort={onSort} />
              {phone && <SortHeader by="change" label={t.quoteTable.change} sort={sort} onSort={onSort} />}
            </th>
            <th className="hide-mobile" aria-sort={ariaSort(sort, 'change')}>
              <SortHeader by="change" label={t.quoteTable.change} sort={sort} onSort={onSort} />
            </th>
            {sessions.size > 1 && <th className="hide-mobile">{t.quoteTable.session}</th>}
            <th className="actions-col hide-mobile">
              <span className="sr-only">{t.quoteTable.compare}</span>
            </th>
            <th>
              <span className="sr-only">{t.quoteTable.remove}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {quotes.map((q) => (
            <tr key={q.symbol}>
              <td className="favorite-cell">
                <StarButton quote={q} {...actions} />
              </td>
              <td className="instrument-cell">
                <Link to={`/stock/${encodeURIComponent(q.symbol)}`}>
                  {/* The company first, its code below. */}
                  <span className="symbol">{q.name ?? q.symbol}</span>
                  <span className="name muted">{q.name && q.symbol}</span>
                  {phone && sessions.size > 1 && q.date && (
                    <time className="muted" dateTime={q.date}>{formatDate(q.date)}</time>
                  )}
                </Link>
              </td>
              <td>
                {formatEur(q.close)}
                <span className={`mobile-only stacked-change ${trendClass(q.change_percent)}`}>
                  {formatPercent(q.change_percent)}
                </span>
              </td>
              <td className="hide-mobile">
                <span className={`book-gain ${trendClass(q.change_percent)}`}>{formatPercent(q.change_percent)}</span>
              </td>
              {sessions.size > 1 && <td className="muted hide-mobile">{formatDate(q.date)}</td>}
              <td className="actions-col hide-mobile">
                <CompareToggle symbol={q.symbol} />
              </td>
              <td className="remove-cell">
                <RemoveButton symbol={q.symbol} onRemove={actions.onRemove} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
