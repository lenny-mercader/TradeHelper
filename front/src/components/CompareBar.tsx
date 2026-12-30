import { type CSSProperties, type ReactNode, useState } from 'react'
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

const EXAMPLES = [
  {
    sector: 'tech', label: 'Apple · Microsoft · Nvidia', symbols: ['AAPL', 'MSFT', 'NVDA'],
    path: 'M6 6h12v12H6z M9 9h6v6H9z M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3',
  },
  {
    sector: 'luxury', label: 'LVMH · Hermès · Kering', symbols: ['MC.PA', 'RMS.PA', 'KER.PA'],
    path: 'M6 4h12l4 6-10 11L2 10z M2 10h20M12 4l-4 6 4 11 4-11z',
  },
  {
    sector: 'auto', label: 'Toyota · Tesla · BYD', symbols: ['TM', 'TSLA', '1211.HK'],
    path: 'M4 10l2-5h12l2 5 2 3v5h-3v-2H5v2H2v-5z M4 10h16M5 13h2m10 0h2',
  },
] as const

function CompareStart({ onChange, children }: Pick<Props, 'onChange'> & { children: ReactNode }) {
  const t = useT().compare
  return (
    <section className="cmp-start" aria-labelledby="compare-intro">
      <h2 id="compare-intro">{t.emptyTitle}</h2>
      <p className="muted">{t.emptyText(COMPARE_MAX)}</p>
      {children}
      <h3 className="eyebrow">{t.start}</h3>
      <div className="cmp-examples">
        {EXAMPLES.map(({ sector, label, symbols, path }) => (
          <button key={sector} type="button" className="secondary" onClick={() => onChange([...symbols])}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
              <path d={path} />
            </svg>
            <strong>{t.examples[sector]}</strong>
            <span className="muted">{label}</span>
            <span className="cmp-example-arrow" aria-hidden="true">→</span>
          </button>
        ))}
      </div>
    </section>
  )
}

/** The compared stocks, which are also the legend of the curves, and the field that adds one. */
export function CompareBar({ symbols, onChange, names, colorOf, changes, onPoint }: Props) {
  const t = useT()
  // Remounted after each choice, so the field is empty and ready for the next stock.
  const [added, setAdded] = useState(0)
  const search = (
    <SearchBox
      key={added}
      autoFocus={added > 0}
      label={t.compare.add}
      placeholder={t.search.byName}
      onSelect={(r) => {
        if (!symbols.includes(r.symbol)) onChange([...symbols, r.symbol])
        setAdded(added + 1)
      }}
    />
  )
  if (!symbols.length) return <CompareStart onChange={onChange}>{search}</CompareStart>
  return (
    <div className="cmp-bar">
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
            <Link to={`/stock/${encodeURIComponent(s)}`} title={names?.[s] ?? s}>
              <span className="cmp-symbol">{s}</span>
              {changes[s] != null && <span className={trendClass(changes[s])}>{formatPercent(changes[s])}</span>}
            </Link>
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
      <div className="cmp-actions">
        {symbols.length < COMPARE_MAX ? search : (
          <span className="cmp-limit muted" role="status">{t.quick.compareFull(COMPARE_MAX)}</span>
        )}
        {symbols.length > 1 && (
          <button type="button" className="link cmp-clear" onClick={() => onChange([])}>
            {t.tray.clear}
          </button>
        )}
      </div>
    </div>
  )
}
