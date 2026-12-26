import type { Quote } from '../api'
import { useT } from '../i18n/context'

const MAX_FAVORITES = 5

export type RowActions = {
  /** Favorites in the whole list, shown or not: they are limited. */
  favoriteCount: number
  onRemove: (symbol: string) => void
  onToggleFavorite: (symbol: string, favorite: boolean) => void
}

/** The star that puts a followed stock on the home page. */
export function StarButton({ quote: q, favoriteCount, onToggleFavorite }: { quote: Quote } & RowActions) {
  const t = useT()
  const disabled = !q.favorite && favoriteCount >= MAX_FAVORITES
  return (
    <button
      type="button"
      className="star-button"
      aria-pressed={q.favorite}
      aria-label={t.quoteTable.favoriteLabel(q.symbol)}
      disabled={disabled}
      title={disabled ? t.quoteTable.favoritesFull(MAX_FAVORITES) : q.favorite ? t.quoteTable.unstar : t.quoteTable.star}
      onClick={() => onToggleFavorite(q.symbol, !q.favorite)}
    >
      {q.favorite ? '★' : '☆'}
    </button>
  )
}

export function RemoveButton({ symbol, onRemove }: { symbol: string; onRemove: (symbol: string) => void }) {
  const t = useT()
  return (
    <button
      type="button"
      className="link remove-button"
      title={t.quoteTable.removeLabel(symbol)}
      aria-label={t.quoteTable.removeLabel(symbol)}
      onClick={() => onRemove(symbol)}
    >
      <span aria-hidden="true">✕</span>
    </button>
  )
}
