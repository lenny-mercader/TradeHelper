import { Link } from 'react-router'
import type { Quote } from '../api'
import { formatDate, formatEur, formatLocal, formatPercent, trendClass } from '../format'
import { CompareToggle } from './QuickActions'
import { useT } from '../i18n/context'

const MAX_FAVORITES = 5

type Props = {
  quotes: Quote[]
  /** Every column; otherwise the company first, its price and its change. */
  pro: boolean
  onRemove?: (symbol: string) => void
  onToggleFavorite?: (symbol: string, favorite: boolean) => void
}

export function QuoteTable({ quotes, pro, onRemove, onToggleFavorite }: Props) {
  const t = useT()
  // The same session for all: said once in the header rather than on every line.
  const sessions = new Set(quotes.map((q) => q.date))
  const session = sessions.size === 1 ? quotes[0]?.date : null
  const favoriteCount = quotes.filter((q) => q.favorite).length

  return (
    <div className="table-wrap">
      <table className="data follow-table">
        <thead>
          <tr>
            {onToggleFavorite && (
              <th>
                <span className="sr-only">{t.quoteTable.favorite}</span>
              </th>
            )}
            <th className="left">
              {t.quoteTable.stock}
              {session && (
                <span className="follow-session">
                  {t.quoteTable.session} : {formatDate(session)}
                </span>
              )}
            </th>
            <th>
              {t.quoteTable.price}
              <span className="mobile-only">{t.quoteTable.andChange}</span>
            </th>
            <th className="hide-mobile">{t.quoteTable.change}</th>
            {pro && <th className="hide-mobile">{t.quoteTable.localPrice}</th>}
            {sessions.size > 1 && <th className="hide-mobile">{t.quoteTable.session}</th>}
            <th className="actions-col hide-mobile">
              <span className="sr-only">{t.quoteTable.compare}</span>
            </th>
            {onRemove && (
              <th>
                <span className="sr-only">{t.quoteTable.remove}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {quotes.map((q) => {
            const disabled = !q.favorite && favoriteCount >= MAX_FAVORITES
            return (
              <tr key={q.symbol}>
                {onToggleFavorite && (
                  <td className="favorite-cell">
                    <button
                      type="button"
                      className="star-button"
                      aria-pressed={q.favorite}
                      aria-label={t.quoteTable.favoriteLabel(q.symbol)}
                      disabled={disabled}
                      title={
                        disabled
                          ? t.quoteTable.favoritesFull(MAX_FAVORITES)
                          : q.favorite
                            ? t.quoteTable.unstar
                            : t.quoteTable.star
                      }
                      onClick={() => onToggleFavorite(q.symbol, !q.favorite)}
                    >
                      {q.favorite ? '★' : '☆'}
                    </button>
                  </td>
                )}
                <td className="instrument-cell">
                  <Link to={`/stock/${encodeURIComponent(q.symbol)}`}>
                    {/* Simple mode: the company first, its code below. */}
                    <span className="symbol">{pro ? q.symbol : (q.name ?? q.symbol)}</span>
                    <span className="name muted" title={q.name ?? undefined}>
                      {pro ? (q.name ?? '') : q.name && q.symbol}
                    </span>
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
                {pro && <td className="muted hide-mobile">{formatLocal(q.close_local, q.currency)}</td>}
                {sessions.size > 1 && <td className="muted hide-mobile">{formatDate(q.date)}</td>}
                <td className="actions-col hide-mobile">
                  <CompareToggle symbol={q.symbol} />
                </td>
                {onRemove && (
                  <td className="remove-cell">
                    <button
                      type="button"
                      className="link remove-button"
                      title={t.quoteTable.removeLabel(q.symbol)}
                      aria-label={t.quoteTable.removeLabel(q.symbol)}
                      onClick={() => onRemove(q.symbol)}
                    >
                      <span aria-hidden="true">✕</span>
                    </button>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
