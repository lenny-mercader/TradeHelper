import { lazy, Suspense, useEffect } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { api, type CompareRow } from '../api'
import { Hint } from '../components/Hint'
import { SearchBox } from '../components/SearchBox'
import { Status } from '../components/Status'
import { formatEur, formatPercent, formatRatio, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { COMPARE_MAX, useCompareList } from '../hooks/useCompareList'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useT } from '../i18n/context'
import type { Messages } from '../i18n/messages/fr'

// The trading grid (and its chart library) is only downloaded when the Graphiques tab opens.
const ChartGrid = lazy(() => import('../components/trading/ChartGrid').then((m) => ({ default: m.ChartGrid })))

const MAX = COMPARE_MAX

/** One-click examples for a first visit: rivals people often weigh against each other. */
const SUGGESTIONS = [
  { label: 'Apple · Microsoft · Nvidia', symbols: ['AAPL', 'MSFT', 'NVDA'] },
  { label: 'LVMH · Hermès · Kering', symbols: ['MC.PA', 'RMS.PA', 'KER.PA'] },
  { label: 'Toyota · Tesla · BYD', symbols: ['TM', 'TSLA', '1211.HK'] },
]

type Metric = {
  /** Label in t.compare.metrics, hint (H1, on hover / focus) in t.compare.hints. */
  id: keyof Messages['compare']['metrics']
  value: (r: CompareRow) => number | null
  format: (n: number | null) => string
  colored?: boolean
  best?: 'max' | 'min'
}

const METRICS: Metric[] = [
  { id: 'close', value: (r) => r.close, format: formatEur },
  { id: 'perf1m', value: (r) => r.perf_1m, format: formatPercent, colored: true, best: 'max' },
  { id: 'perf1y', value: (r) => r.perf_1y, format: formatPercent, colored: true, best: 'max' },
  { id: 'perf5y', value: (r) => r.perf_5y, format: formatPercent, colored: true, best: 'max' },
  // No "best" volatility: a calmer stock is not a better one, just a different risk.
  { id: 'volatility', value: (r) => r.volatility_1y, format: formatRatio },
  { id: 'high', value: (r) => r.high_52w, format: formatEur },
  { id: 'low', value: (r) => r.low_52w, format: formatEur },
]

function bestValue(rows: CompareRow[], metric: Metric): number | null {
  const values = rows.map(metric.value).filter((v): v is number => v != null)
  if (!metric.best || values.length < 2) return null
  return metric.best === 'max' ? Math.max(...values) : Math.min(...values)
}

export function ComparePage() {
  const t = useT()
  useDocumentTitle(t.compare.title)
  const [params, setParams] = useSearchParams()
  const compare = useCompareList()
  // A shared link (?s=...) wins; otherwise the selection picked on other pages.
  const fromUrl = (params.get('s') ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, MAX)
  const symbols = fromUrl.length ? fromUrl : compare.symbols
  const urlKey = fromUrl.join(',')
  // A close-up of one stock, opened full screen from its page (?full=1): it leaves the
  // selection as it was, and closing it goes back to that page.
  const focus = params.get('full') === '1' && fromUrl.length === 1
  const navigate = useNavigate()
  const location = useLocation()
  const leaveFocus = () =>
    location.key !== 'default' ? navigate(-1) : navigate(`/stock/${encodeURIComponent(fromUrl[0])}`, { replace: true })
  // Opening a link makes it the current selection, so the other pages show the same one.
  useEffect(() => {
    if (!focus && urlKey && urlKey !== compare.symbols.join(',')) compare.set(urlKey.split(','))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlKey])
  const key = symbols.join(',')
  const view = params.get('view') === 'charts' ? 'charts' : 'table'
  // The comparison table is only computed when shown (it loads every stock server-side).
  const data = useApi(view === 'table' && key ? key : null, () => api.compare(symbols))

  const setSymbols = (next: string[]) => {
    compare.set(next)
    const p: Record<string, string> = {}
    if (next.length) p.s = next.join(',')
    if (view === 'charts') p.view = 'charts'
    setParams(p)
  }
  const setView = (next: 'table' | 'charts') => {
    const p: Record<string, string> = {}
    if (symbols.length) p.s = symbols.join(',')
    if (next === 'charts') p.view = 'charts'
    setParams(p)
  }
  const rows = data.data ?? []

  const tabs = (
    <div className="segmented compare-tabs" role="group" aria-label={t.compare.viewLabel}>
      <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>
        {t.compare.table}
      </button>
      <button type="button" aria-pressed={view === 'charts'} onClick={() => setView('charts')}>
        {t.compare.charts}
      </button>
    </div>
  )

  if (view === 'charts') {
    return (
      <>
        <div className="page-head">
          <h1>{t.compare.title}</h1>
          {tabs}
        </div>
        <Suspense fallback={<p className="muted">{t.compare.loadingCharts}</p>}>
          <ChartGrid symbols={symbols} onChange={setSymbols} focus={focus} onLeave={leaveFocus} />
        </Suspense>
      </>
    )
  }

  return (
    <>
      <div className="page-head">
        <h1>{t.compare.title}</h1>
        {tabs}
      </div>
      <p className="muted">
        {t.compare.introBefore}
        <span className="best-swatch">{t.compare.introHighlighted}</span>
        {t.compare.introAfter}
      </p>

      <div className="toolbar">
        {symbols.length < MAX && (
          <SearchBox
            placeholder={t.compare.add}
            onSelect={(r) => !symbols.includes(r.symbol) && setSymbols([...symbols, r.symbol])}
          />
        )}
      </div>

      {symbols.length === 0 && (
        <div className="empty-state">
          <span className="welcome-mark" aria-hidden="true">
            ◆
          </span>
          <p className="empty-title">{t.compare.emptyTitle}</p>
          <p className="muted">{t.compare.emptyText(MAX)}</p>
          <div className="suggestions">
            <span className="eyebrow">{t.compare.start}</span>
            {SUGGESTIONS.map((s) => (
              <button key={s.label} type="button" className="secondary" onClick={() => setSymbols(s.symbols)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <Status
        loading={data.loading}
        error={data.error}
        loadingText={t.compare.computing}
      />

      {rows.length === 1 && (
        <p className="muted small hint">{t.compare.addAnother}</p>
      )}
      {rows.length > 0 && (
        <div className="table-wrap">
          <table className="data compare">
            <caption className="sr-only">{t.compare.caption}</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">{t.compare.criterion}</span>
                </th>
                {rows.map((r) => (
                  <th key={r.symbol} scope="col">
                    <Link to={`/stock/${encodeURIComponent(r.symbol)}`}>{r.symbol}</Link>
                    <button
                      type="button"
                      className="quick-action compare-remove"
                      aria-label={t.compare.removeLabel(r.symbol)}
                      title={t.compare.remove}
                      onClick={() => setSymbols(symbols.filter((s) => s !== r.symbol))}
                    >
                      ×
                    </button>
                    <div className="name" title={r.name ?? undefined}>
                      {r.name ?? ''}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {METRICS.map((m) => {
                const best = bestValue(rows, m)
                return (
                  <tr key={m.id}>
                    <th scope="row">
                      {t.compare.hints[m.id] ? <Hint text={t.compare.hints[m.id]!}>{t.compare.metrics[m.id]}</Hint> : t.compare.metrics[m.id]}
                    </th>
                    {rows.map((r) => {
                      const v = m.value(r)
                      const classes = [
                        m.colored ? trendClass(v) : '',
                        best !== null && v === best ? 'best' : '',
                      ].join(' ')
                      return (
                        <td key={r.symbol} className={classes}>
                          {r.error ? (
                            m === METRICS[0] ? (
                              <span className="muted" title={r.error}>
                                {t.compare.unavailable}
                              </span>
                            ) : (
                              ''
                            )
                          ) : (
                            <>
                              {m.format(v)}
                              {best !== null && v === best && <span className="sr-only">{t.compare.best}</span>}
                            </>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
