import { type CSSProperties, useState } from 'react'
import { Link } from 'react-router'
import { formatPercent, trendClass } from '../format'
import { COMPARE_MAX } from '../hooks/useCompareList'
import { useT } from '../i18n/context'
import { SearchBox } from './SearchBox'

type Props = {
  symbols: string[]
  onChange: (symbols: string[]) => void
  /** Full names, for the pointer. */
  names?: Record<string, string | null>
  colorOf: (symbol: string) => string
  /** Change of each stock over the period of the curves. */
  changes: Record<string, number | null>
  /** The stock pointed at, whose curve comes forward. */
  onPoint: (symbol: string | null) => void
}

/** The compared stocks, which are also the legend of the curves, and the field that adds one. */
export function CompareBar({ symbols, onChange, names, colorOf, changes, onPoint }: Props) {
  const t = useT()
  // Remounted after each choice, so the field is empty and ready for the next stock.
  const [added, setAdded] = useState(0)
  return (
    <div className="cmp-bar">
      {symbols.length > 0 && (
        <ul className="cmp-chips">
          {symbols.map((s) => (
            <li
              key={s}
              style={{ '--own': colorOf(s) } as CSSProperties}
              onMouseEnter={() => onPoint(s)}
              onMouseLeave={() => onPoint(null)}
              onFocus={() => onPoint(s)}
              onBlur={() => onPoint(null)}
            >
              <Link to={`/stock/${encodeURIComponent(s)}`} title={names?.[s] ?? undefined}>
                {s}
              </Link>
              {changes[s] != null && <span className={trendClass(changes[s])}>{formatPercent(changes[s])}</span>}
              <button
                type="button"
                className="link"
                aria-label={t.compare.removeLabel(s)}
                title={t.compare.remove}
                onClick={() => {
                  onPoint(null)
                  onChange(symbols.filter((x) => x !== s))
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {symbols.length < COMPARE_MAX && (
        <SearchBox
          key={added}
          autoFocus={added > 0}
          placeholder={t.compare.add}
          onSelect={(r) => {
            if (!symbols.includes(r.symbol)) onChange([...symbols, r.symbol])
            setAdded(added + 1)
          }}
        />
      )}
      {symbols.length > 1 && (
        <button type="button" className="link cmp-clear" onClick={() => onChange([])}>
          {t.tray.clear}
        </button>
      )}
    </div>
  )
}
