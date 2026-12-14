import { Link } from 'react-router'
import type { Quote } from '../api'
import { formatDate, formatEur, formatLocal, formatPercent, trendClass } from '../format'
import { CompareToggle } from './QuickActions'
import { useT } from '../i18n/context'

const MAX_FAVORITES = 5

type Props = {
  quotes: Quote[]
  onRemove?: (symbol: string) => void
  onToggleFavorite?: (symbol: string, favorite: boolean) => void
}

export function QuoteTable({ quotes, onRemove, onToggleFavorite }: Props) {
  const t = useT()
  const favoriteCount = quotes.filter((q) => q.favorite).length

  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            {onToggleFavorite && (
              <th>
                <span className="sr-only">{t.quoteTable.favorite}</span>
              </th>
            )}
            <th className="left">{t.quoteTable.stock}</th>
            <th>
              {t.quoteTable.price}
              <span className="mobile-only">{t.quoteTable.andChange}</span>
            </th>
            <th className="hide-mobile">{t.quoteTable.change}</th>
            <th className="hide-mobile">{t.quoteTable.localPrice}</th>
            <th className="hide-mobile">{t.quoteTable.session}</th>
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
                    <span className="symbol">{q.symbol}</span>
                    <span className="name muted" title={q.name ?? undefined}>{q.name ?? ''}</span>
                  </Link>
                </td>
                <td>
                  {formatEur(q.close)}
                  <span className={`mobile-only stacked-change ${trendClass(q.change_percent)}`}>
                    {formatPercent(q.change_percent)}
                  </span>
                </td>
                <td className={`hide-mobile ${trendClass(q.change_percent)}`}>{formatPercent(q.change_percent)}</td>
                <td className="muted hide-mobile">{formatLocal(q.close_local, q.currency)}</td>
                <td className="muted hide-mobile">{formatDate(q.date)}</td>
                <td className="actions-col hide-mobile">
                  <CompareToggle symbol={q.symbol} />
                </td>
                {onRemove && (
                  <td className="remove-cell">
                    <button
                      type="button"
                      className="link remove-button"
                      aria-label={t.quoteTable.removeLabel(q.symbol)}
                      onClick={() => onRemove(q.symbol)}
                    >
                      <span className="remove-label">{t.quoteTable.remove}</span>
                      <span className="remove-icon" aria-hidden="true">
                        ×
                      </span>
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
