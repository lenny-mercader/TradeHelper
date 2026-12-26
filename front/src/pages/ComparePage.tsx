import { lazy, Suspense, useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { api, type Period } from '../api'
import { resolveSlots, seriesColor } from '../chartColors'
import { CompareBar } from '../components/CompareBar'
import { CompareSheet } from '../components/CompareSheet'
import { CompareTable } from '../components/CompareTable'
import { PerformanceChart } from '../components/PerformanceChart'
import { Status } from '../components/Status'
import { useApi } from '../hooks/useApi'
import { COMPARE_MAX, useCompareList } from '../hooks/useCompareList'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useProMode } from '../hooks/useProMode'
import { useT } from '../i18n/context'
import { loadFresh } from '../loadFresh'

// The trading grid (and its chart library) is a file of its own, for the Graphiques tab only.
const loadGrid = () => import('../components/trading/ChartGrid')
const ChartGrid = lazy(() => loadFresh(loadGrid).then((m) => ({ default: m.ChartGrid })))

const MAX = COMPARE_MAX

/** One-click examples for a first visit: rivals people often weigh against each other. */
const SUGGESTIONS = [
  { label: 'Apple · Microsoft · Nvidia', symbols: ['AAPL', 'MSFT', 'NVDA'] },
  { label: 'LVMH · Hermès · Kering', symbols: ['MC.PA', 'RMS.PA', 'KER.PA'] },
  { label: 'Toyota · Tesla · BYD', symbols: ['TM', 'TSLA', '1211.HK'] },
]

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
  // Downloaded once the page has settled: the tab opens at once, even if the site is updated meanwhile.
  useEffect(() => {
    const timer = setTimeout(() => void loadGrid().catch(() => {}), 1500)
    return () => clearTimeout(timer)
  }, [])
  const key = symbols.join(',')
  const view = params.get('view') === 'charts' ? 'charts' : 'table'
  const pro = useProMode()
  const [period, setPeriod] = useState<Period>('1Y')
  const [pointed, setPointed] = useState<string | null>(null)
  // A stock keeps its color while others come and go.
  const [stored, setStored] = useState<Record<string, number>>({})
  const slots = resolveSlots(symbols, stored)
  if (symbols.some((s) => slots[s] !== stored[s])) setStored(slots)
  const colorOf = (symbol: string) => seriesColor(slots[symbol] ?? 0)

  // Only asked for when shown: the server loads every stock.
  const overview = view === 'table' && key
  const data = useApi(overview ? key : null, () => api.compare(symbols), { keepPrevious: true })
  const curves = useApi(overview ? `${key}|${period}` : null, () => api.performance(symbols, period), { keepPrevious: true })
  // The answers of the previous selection stay while the new ones load, without what was removed.
  const rows = symbols.flatMap((s) => (data.data ?? []).filter((r) => r.symbol === s))
  const shown = curves.data && { ...curves.data, series: curves.data.series.filter((s) => symbols.includes(s.symbol)) }
  // A stock never opened takes a few seconds: it says so instead of being missing.
  const pending = data.loading ? symbols.filter((s) => !rows.some((r) => r.symbol === s)) : []
  // After the comparison, which loads the stocks never opened: these figures only read what is stored.
  const ready = pro && rows.length === symbols.length && !data.loading
  const figures = useApi(overview && ready ? `figures|${key}` : null, () => api.compareFigures(symbols), { keepPrevious: true })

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

  // Without a stock, both views are the same invitation to pick some.
  if (view === 'charts' && symbols.length > 0) {
    return (
      <div className="cmp">
        <div className="page-head">
          <h1>{t.compare.title}</h1>
          {tabs}
        </div>
        <Suspense fallback={<p className="muted">{t.compare.loadingCharts}</p>}>
          <ChartGrid symbols={symbols} onChange={setSymbols} colorOf={colorOf} focus={focus} onLeave={leaveFocus} />
        </Suspense>
      </div>
    )
  }

  return (
    <div className="cmp">
      <div className="page-head">
        <h1>{t.compare.title}</h1>
        {tabs}
      </div>

      <CompareBar
        symbols={symbols}
        onChange={setSymbols}
        names={Object.fromEntries(rows.map((r) => [r.symbol, r.name]))}
        colorOf={colorOf}
        changes={Object.fromEntries((shown?.series ?? []).map((s) => [s.symbol, s.values.findLast((v) => v !== null) ?? null]))}
        onPoint={setPointed}
      />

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

      {symbols.length > 0 && (
        <>
          <PerformanceChart
            symbols={symbols}
            data={{ data: shown, loading: curves.loading, error: curves.error }}
            period={period}
            onPeriodChange={setPeriod}
            colorOf={colorOf}
            together
            active={pointed}
          />
          <Status loading={pending.length > 0 && (pro || rows.length === 0)} error={data.error} loadingText={t.compare.computing} />
          {rows.length > 0 &&
            (pro ? (
              <CompareSheet rows={rows} figures={figures.data ?? (figures.error ? [] : null)} colorOf={colorOf} onPoint={setPointed} />
            ) : (
              <CompareTable rows={rows} pending={pending} colorOf={colorOf} onPoint={setPointed} />
            ))}
          {figures.error && <p className="muted small">{t.compare.sheetFailed}</p>}
          {rows.length === 1 && <p className="muted small">{t.compare.addAnother}</p>}
          {rows.length > 1 && (
            <p className="muted small cmp-note">
              {t.compare.introBefore}
              <span className="best-swatch">{t.compare.introHighlighted}</span>
              {t.compare.introAfter}
              {pro && ` ${t.compare.sheetNote}`}
            </p>
          )}
        </>
      )}
    </div>
  )
}
