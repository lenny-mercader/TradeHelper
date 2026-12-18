import { Link } from 'react-router'
import type { Quote } from '../api'
import { formatDate, formatPercent, trendClass } from '../format'
import { useT } from '../i18n/context'

type Props = {
  title: string
  quotes: Quote[]
  emptyText: string
  /** The session the panel's figures describe: a row from another one says its own date. */
  mainDate?: string | null
}

/** Compact ranked list for the homepage watchlist panel (gainers / losers / favorites). */
export function MiniQuoteList({ title, quotes, emptyText, mainDate }: Props) {
  const t = useT()
  return (
    <div className="mini-quote-list">
      <h3>{title}</h3>
      {quotes.length === 0 && <p className="muted">{emptyText}</p>}
      {quotes.length > 0 && (
        <ul>
          {quotes.map((q) => (
            <li key={q.symbol}>
              <Link to={`/stock/${encodeURIComponent(q.symbol)}`}>
                <span className="symbol">{q.symbol}</span>
                <span className="name muted" title={q.name ?? undefined}>
                  {q.name ?? ''}
                  {q.date && mainDate && q.date !== mainDate && (
                    <span className="row-date">{t.session.closeOf(formatDate(q.date))}</span>
                  )}
                </span>
                <span className={trendClass(q.change_percent)}>
                  {formatPercent(q.change_percent)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
