import { lazy, Suspense, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, type CompareRow } from '../api'
import { Hint } from '../components/Hint'
import { SearchBox } from '../components/SearchBox'
import { Status } from '../components/Status'
import { formatEur, formatPercent, formatRatio, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { COMPARE_MAX, useCompareList } from '../hooks/useCompareList'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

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
  label: string
  /** Shown on hover / focus of the label (H1). */
  hint?: string
  value: (r: CompareRow) => number | null
  format: (n: number | null) => string
  colored?: boolean
  best?: 'max' | 'min'
}

const METRICS: Metric[] = [
  { label: 'Dernière clôture', value: (r) => r.close, format: formatEur, hint: 'Cours de clôture de la dernière séance, converti en euros.' },
  { label: 'Performance sur 1 mois', value: (r) => r.perf_1m, format: formatPercent, colored: true, best: 'max' },
  { label: 'Performance sur 1 an', value: (r) => r.perf_1y, format: formatPercent, colored: true, best: 'max' },
  { label: 'Performance sur 5 ans', value: (r) => r.perf_5y, format: formatPercent, colored: true, best: 'max' },
  {
    label: 'Volatilité sur 1 an',
    value: (r) => r.volatility_1y,
    format: formatRatio,
    best: 'min',
    hint: 'Ampleur habituelle des variations, ramenée à un an. Plus elle est faible, plus l’action est stable : c’est la plus faible qui est surlignée.',
  },
  { label: 'Plus haut sur 1 an', value: (r) => r.high_52w, format: formatEur, hint: 'Plus haut cours de clôture des 52 dernières semaines.' },
  { label: 'Plus bas sur 1 an', value: (r) => r.low_52w, format: formatEur, hint: 'Plus bas cours de clôture des 52 dernières semaines.' },
]

function bestValue(rows: CompareRow[], metric: Metric): number | null {
  const values = rows.map(metric.value).filter((v): v is number => v != null)
  if (!metric.best || values.length < 2) return null
  return metric.best === 'max' ? Math.max(...values) : Math.min(...values)
}

export function ComparePage() {
  useDocumentTitle('Comparateur')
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
  // Opening a link makes it the current selection, so the other pages show the same one.
  useEffect(() => {
    if (urlKey && urlKey !== compare.symbols.join(',')) compare.set(urlKey.split(','))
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
    <div className="segmented compare-tabs" role="group" aria-label="Vue du comparateur">
      <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>
        Tableau
      </button>
      <button type="button" aria-pressed={view === 'charts'} onClick={() => setView('charts')}>
        Graphiques
      </button>
    </div>
  )

  if (view === 'charts') {
    return (
      <>
        <div className="page-head">
          <h1>Comparateur</h1>
          {tabs}
        </div>
        <Suspense fallback={<p className="muted">Chargement des graphiques…</p>}>
          <ChartGrid symbols={symbols} onChange={setSymbols} />
        </Suspense>
      </>
    )
  }

  return (
    <>
      <div className="page-head">
        <h1>Comparateur</h1>
        {tabs}
      </div>
      <p className="muted">
        Toutes les valeurs sont en euros, au taux BCE de chaque séance. La meilleure valeur de chaque
        ligne est <span className="best-swatch">surlignée</span>.
      </p>

      <div className="toolbar">
        {symbols.length < MAX && (
          <SearchBox
            placeholder="Ajouter une action à comparer…"
            onSelect={(r) => !symbols.includes(r.symbol) && setSymbols([...symbols, r.symbol])}
          />
        )}
      </div>

      {symbols.length === 0 && (
        <div className="empty-state">
          <span className="welcome-mark" aria-hidden="true">
            ◆
          </span>
          <p className="empty-title">Mettez vos actions côte à côte</p>
          <p className="muted">
            Ajoutez jusqu’à {MAX} actions, d’ici ou d’ailleurs, pour comparer leurs performances,
            leur volatilité et leurs extrêmes sur un an, en euros.
          </p>
          <div className="suggestions">
            <span className="eyebrow">Pour commencer</span>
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
        loadingText="Calcul… (les actions jamais ouvertes sont chargées au passage)"
      />

      {rows.length === 1 && (
        <p className="muted small hint">Ajoutez une autre action avec le champ ci-dessus pour la comparer.</p>
      )}
      {rows.length > 0 && (
        <div className="table-wrap">
          <table className="data compare">
            <caption className="sr-only">Comparaison des actions sélectionnées</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Critère</span>
                </th>
                {rows.map((r) => (
                  <th key={r.symbol} scope="col">
                    <Link to={`/stock/${encodeURIComponent(r.symbol)}`}>{r.symbol}</Link>
                    <button
                      type="button"
                      className="quick-action compare-remove"
                      aria-label={`Retirer ${r.symbol} de la comparaison`}
                      title="Retirer de la comparaison"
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
                  <tr key={m.label}>
                    <th scope="row">
                      {m.hint ? <Hint text={m.hint}>{m.label}</Hint> : m.label}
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
                                Données indisponibles
                              </span>
                            ) : (
                              ''
                            )
                          ) : (
                            <>
                              {m.format(v)}
                              {best !== null && v === best && <span className="sr-only"> (meilleure valeur)</span>}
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
