import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { compareUrl, COMPARE_MAX, useCompareList } from '../hooks/useCompareList'
import { useT } from '../i18n/context'

/**
 * Bar at the bottom of every page while stocks are picked for comparison: what is in the
 * selection, and one click to compare them. Hidden on the comparator itself. It folds into a
 * small button (remembered) so it never hides a form or a chart.
 */
const FOLDED_KEY = 'compareTray.folded'

function storedFolded() {
  try {
    return localStorage.getItem(FOLDED_KEY) === '1'
  } catch {
    return false
  }
}

export function CompareTray() {
  const compare = useCompareList()
  const t = useT()
  const { pathname } = useLocation()
  const [folded, setFolded] = useState(storedFolded)
  function fold(next: boolean) {
    setFolded(next)
    try {
      localStorage.setItem(FOLDED_KEY, next ? '1' : '0')
    } catch {
      // private browsing: for this page only
    }
  }
  if (compare.symbols.length === 0 || pathname.startsWith('/compare')) return null

  if (folded) {
    return (
      <button
        type="button"
        className="compare-tray-pill"
        aria-label={t.tray.unfold}
        title={t.tray.unfold}
        onClick={() => fold(false)}
      >
        ⇄ {compare.symbols.length}
      </button>
    )
  }

  return (
    <aside className="compare-tray" aria-label={t.tray.label}>
      <span className="eyebrow">
        {t.tray.eyebrow} · {compare.symbols.length}/{COMPARE_MAX}
      </span>
      <ul className="compare-tray-chips">
        {compare.symbols.map((s) => (
          <li key={s}>
            <Link to={`/stock/${encodeURIComponent(s)}`}>{s}</Link>
            <button type="button" className="link" aria-label={t.tray.remove(s)} onClick={() => compare.remove(s)}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="compare-tray-actions">
        <button type="button" className="link" onClick={compare.clear}>
          {t.tray.clear}
        </button>
        <Link className="button" to={compareUrl(compare.symbols)}>
          {compare.symbols.length > 1 ? t.tray.compare : t.tray.open}
        </Link>
        <button
          type="button"
          className="link compare-tray-fold"
          aria-label={t.tray.fold}
          title={t.tray.fold}
          onClick={() => fold(true)}
        >
          ▾
        </button>
      </div>
    </aside>
  )
}
