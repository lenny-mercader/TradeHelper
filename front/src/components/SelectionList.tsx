import type { Quote } from '../api'
import { formatPercent, trendClass } from '../format'
import { useT } from '../i18n/context'

type Props = {
  quotes: Quote[]
  selected: string[]
  max: number
  colorOf: (symbol: string) => string
  /** Change over the period of each stock shown, in %. */
  changes: Record<string, number | null>
  onToggle: (symbol: string) => void
}

/** Checkable list of instruments; doubles as the chart legend (color swatch + name). */
export function SelectionList({ quotes, selected, max, colorOf, changes, onToggle }: Props) {
  const t = useT()
  const full = selected.length >= max
  return (
    <div className="selection-list">
      <div className="selection-head">
        <strong>{t.selection.title}</strong>
        <span className="muted">
          {selected.length}/{max}
          {full && ` · ${t.selection.max(max)}`}
        </span>
      </div>
      <ul>
        {quotes.map((q) => {
          const checked = selected.includes(q.symbol)
          const disabled = !checked && full
          return (
            <li key={q.symbol} className={disabled ? 'disabled' : undefined}>
              <label title={disabled ? t.selection.maxStocks(max) : undefined}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => onToggle(q.symbol)}
                />
                <span
                  className="swatch"
                  style={{ background: checked ? colorOf(q.symbol) : 'transparent' }}
                />
                <span className="symbol">{q.symbol}</span>
                <span className="name muted" title={q.name ?? undefined}>{q.name ?? ''}</span>
                {checked && q.symbol in changes && (
                  <span className={`change ${trendClass(changes[q.symbol])}`}>{formatPercent(changes[q.symbol])}</span>
                )}
              </label>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
