import { Link } from 'react-router'
import type { Quote } from '../api'
import { formatDate, formatEur, formatLocal, formatPercent, trendClass } from '../format'
import { CompareToggle } from './QuickActions'

const MAX_FAVORITES = 5

type Props = {
  quotes: Quote[]
  onRemove?: (symbol: string) => void
  onToggleFavorite?: (symbol: string, favorite: boolean) => void
}

export function QuoteTable({ quotes, onRemove, onToggleFavorite }: Props) {
  const favoriteCount = quotes.filter((q) => q.favorite).length

  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            {onToggleFavorite && (
              <th>
                <span className="sr-only">Favori</span>
              </th>
            )}
            <th className="left">Action</th>
            <th>
              Cours
              <span className="mobile-only"> et variation</span>
            </th>
            <th className="hide-mobile">Variation</th>
            <th className="hide-mobile">Prix local</th>
            <th className="hide-mobile">Séance</th>
            <th className="actions-col hide-mobile">
              <span className="sr-only">Comparer</span>
            </th>
            {onRemove && (
              <th>
                <span className="sr-only">Retirer</span>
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
                      aria-label={`${q.symbol} en favori sur l’accueil`}
                      disabled={disabled}
                      title={
                        disabled
                          ? `${MAX_FAVORITES} favoris au plus : retirez-en un pour choisir celui-ci`
                          : q.favorite
                            ? 'Retirer des favoris de l’accueil'
                            : 'Mettre en favori sur l’accueil'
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
                      aria-label={`Retirer ${q.symbol} de Ma liste`}
                      onClick={() => onRemove(q.symbol)}
                    >
                      <span className="remove-label">Retirer</span>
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
