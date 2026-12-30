import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { BenchmarkPicker } from './BenchmarkPicker'
import { useBenchmark } from '../hooks/useBenchmark'
import { compareUrl, COMPARE_MAX, useCompareList } from '../hooks/useCompareList'
import { useT } from '../i18n/context'

/**
 * Bar at the bottom of every page while stocks are picked for comparison: what is in the
 * selection, and one click to compare them. Hidden on the comparator itself. It folds into a
 * small button (remembered) so it never hides a form or a chart. On the portfolio and the
 * simulator it also holds, first, the index their performance is compared with.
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
  const [benchmark, pickBenchmark] = useBenchmark()
  const withIndex = pathname === '/portfolio' || pathname === '/simulator'
  const count = compare.symbols.length
  function fold(next: boolean) {
    setFolded(next)
    try {
      localStorage.setItem(FOLDED_KEY, next ? '1' : '0')
    } catch {
      // private browsing: for this page only
    }
  }
  if ((count === 0 && !withIndex) || pathname.startsWith('/compare')) return null

  const foldLabel = folded ? t.tray.unfold : t.tray.fold
  return (
    <aside className={folded ? 'compare-tray-collapsed' : 'compare-tray'} aria-label={t.tray.label}>
      {!folded && withIndex && <BenchmarkPicker value={benchmark} onChange={pickBenchmark} className="tray-benchmark" />}
      {!folded && withIndex && count > 0 && <span className="nav-divider" aria-hidden="true" />}
      {!folded && count > 0 && (
        <>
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
              <span className="tray-wide-label">{count > 1 ? t.tray.compare : t.tray.open}</span>
              <span className="tray-short-label">{t.site.nav.compare} ({count})</span>
            </Link>
          </div>
        </>
      )}
      <button
        type="button"
        className={folded ? 'compare-tray-pill' : 'link compare-tray-fold'}
        aria-label={foldLabel}
        aria-expanded={!folded}
        title={foldLabel}
        onClick={() => fold(!folded)}
      >
        {folded ? <>⇄ {count || ''}</> : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="m5 9 7 7 7-7" />
          </svg>
        )}
      </button>
    </aside>
  )
}
