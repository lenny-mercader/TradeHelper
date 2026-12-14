import { useState } from 'react'
import { COMPARE_MAX, useCompareList } from '../hooks/useCompareList'
import { useFollowed } from '../hooks/useFollowed'
import { useT } from '../i18n/context'

type Props = {
  symbol: string
  /** "icon" for table rows and cards, "full" for a stock page's header. */
  variant?: 'icon' | 'full'
}

/** Adds a stock to (or removes it from) "Ma liste", from any page. */
export function FollowToggle({ symbol, variant = 'icon' }: Props) {
  const { isFollowed, isBusy, toggle } = useFollowed()
  const t = useT()
  const [error, setError] = useState(false)
  const followed = isFollowed(symbol)
  const label = followed ? t.quick.unfollow(symbol) : t.quick.follow(symbol)

  return (
    <button
      type="button"
      className={variant === 'icon' ? `quick-action${followed ? ' on' : ''}` : followed ? 'secondary' : undefined}
      aria-pressed={followed}
      aria-label={variant === 'icon' ? label : undefined}
      title={error ? t.quick.failed : label}
      disabled={isBusy(symbol)}
      onClick={(e) => {
        e.stopPropagation()
        setError(false)
        toggle(symbol).catch(() => setError(true))
      }}
    >
      {variant === 'icon' ? (followed ? '✓' : '+') : followed ? t.quick.inList : t.quick.followFull}
    </button>
  )
}

/** Puts a stock in the comparison selection (see CompareTray), from any page. */
export function CompareToggle({ symbol, variant = 'icon' }: Props) {
  const t = useT()
  const compare = useCompareList()
  const selected = compare.has(symbol)
  const blocked = !selected && compare.full
  const label = selected
    ? t.quick.compareRemove(symbol)
    : blocked
      ? t.quick.compareFull(COMPARE_MAX)
      : t.quick.compareAdd(symbol)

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
      {variant === 'icon' ? '⇄' : selected ? t.quick.inCompare : t.quick.compareFull2}
    </button>
  )
}

/** Says once, in words, what the two icon buttons do (criterion H2: an icon alone is ambiguous). */
export function QuickActionsLegend() {
  const t = useT()
  return (
    <span className="muted small quick-legend">
      <span className="quick-legend-icon" aria-hidden="true">
        +
      </span>{' '}
      {t.quick.legendFollow} ·{' '}
      <span className="quick-legend-icon" aria-hidden="true">
        ⇄
      </span>{' '}
      {t.quick.legendCompare}
    </span>
  )
}
