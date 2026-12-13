import { Link, useLocation } from 'react-router'
import { compareUrl, COMPARE_MAX, useCompareList } from '../hooks/useCompareList'

/**
 * Bar at the bottom of every page while stocks are picked for comparison: what is in the
 * selection, and one click to compare them. Hidden on the comparator itself.
 */
export function CompareTray() {
  const compare = useCompareList()
  const { pathname } = useLocation()
  if (compare.symbols.length === 0 || pathname.startsWith('/compare')) return null

  return (
    <aside className="compare-tray" aria-label="Actions à comparer">
      <span className="eyebrow">
        À comparer · {compare.symbols.length}/{COMPARE_MAX}
      </span>
      <ul className="compare-tray-chips">
        {compare.symbols.map((s) => (
          <li key={s}>
            <Link to={`/stock/${encodeURIComponent(s)}`}>{s}</Link>
            <button type="button" className="link" aria-label={`Retirer ${s}`} onClick={() => compare.remove(s)}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="compare-tray-actions">
        <button type="button" className="link" onClick={compare.clear}>
          Vider
        </button>
        <Link className="button" to={compareUrl(compare.symbols)}>
          {compare.symbols.length > 1 ? 'Comparer →' : 'Ouvrir le comparateur →'}
        </Link>
      </div>
    </aside>
  )
}
