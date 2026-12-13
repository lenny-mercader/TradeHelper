import { useState } from 'react'
import { COMPARE_MAX, useCompareList } from '../hooks/useCompareList'
import { useFollowed } from '../hooks/useFollowed'

type Props = {
  symbol: string
  /** "icon" for table rows and cards, "full" for a stock page's header. */
  variant?: 'icon' | 'full'
}

/** Adds a stock to (or removes it from) "Ma liste", from any page. */
export function FollowToggle({ symbol, variant = 'icon' }: Props) {
  const { isFollowed, isBusy, toggle } = useFollowed()
  const [error, setError] = useState(false)
  const followed = isFollowed(symbol)
  const label = followed ? `Retirer ${symbol} de Ma liste` : `Ajouter ${symbol} à Ma liste`

  return (
    <button
      type="button"
      className={variant === 'icon' ? `quick-action${followed ? ' on' : ''}` : followed ? 'secondary' : undefined}
      aria-pressed={followed}
      aria-label={variant === 'icon' ? label : undefined}
      title={error ? 'Échec, réessayez' : label}
      disabled={isBusy(symbol)}
      onClick={(e) => {
        e.stopPropagation()
        setError(false)
        toggle(symbol).catch(() => setError(true))
      }}
    >
      {variant === 'icon' ? (followed ? '✓' : '+') : followed ? '✓ Dans Ma liste' : '+ Suivre'}
    </button>
  )
}

/** Puts a stock in the comparison selection (see CompareTray), from any page. */
export function CompareToggle({ symbol, variant = 'icon' }: Props) {
  const compare = useCompareList()
  const selected = compare.has(symbol)
  const blocked = !selected && compare.full
  const label = selected
    ? `Retirer ${symbol} du comparateur`
    : blocked
      ? `Comparateur plein (${COMPARE_MAX} actions)`
      : `Ajouter ${symbol} au comparateur`

  return (
    <button
      type="button"
      className={variant === 'icon' ? `quick-action${selected ? ' on' : ''}` : 'secondary'}
      aria-pressed={selected}
      aria-label={variant === 'icon' ? label : undefined}
      title={label}
      disabled={blocked}
      onClick={(e) => {
        e.stopPropagation()
        compare.toggle(symbol)
      }}
    >
      {variant === 'icon' ? '⇄' : selected ? '✓ Au comparateur' : '⇄ Comparer'}
    </button>
  )
}

/** Says once, in words, what the two icon buttons do (criterion H2: an icon alone is ambiguous). */
export function QuickActionsLegend() {
  return (
    <span className="muted small quick-legend">
      <span className="quick-legend-icon" aria-hidden="true">
        +
      </span>{' '}
      ajoute à Ma liste ·{' '}
      <span className="quick-legend-icon" aria-hidden="true">
        ⇄
      </span>{' '}
      ajoute au comparateur
    </span>
  )
}
