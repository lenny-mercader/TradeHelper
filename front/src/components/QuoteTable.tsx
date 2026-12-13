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
            <th>Cours</th>
            <th>Variation</th>
            <th>Prix local</th>
            <th>Séance</th>
            <th className="actions-col">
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
                <td>{formatEur(q.close)}</td>
                <td className={trendClass(q.change_percent)}>{formatPercent(q.change_percent)}</td>
                <td className="muted">{formatLocal(q.close_local, q.currency)}</td>
                <td className="muted">{formatDate(q.date)}</td>
                <td className="actions-col">
                  <CompareToggle symbol={q.symbol} />
                </td>
                {onRemove && (
                  <td>
                    <button
                      type="button"
                      className="link"
                      aria-label={`Retirer ${q.symbol} de Ma liste`}
                      onClick={() => onRemove(q.symbol)}
                    >
                      Retirer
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
