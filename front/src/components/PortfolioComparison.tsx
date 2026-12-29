import { useMemo, useState } from 'react'
import { api, BENCHMARKS, type Benchmark, type Portfolio, type PortfolioHistory, type PortfolioItem } from '../api'
import { SERIES_SLOTS, seriesColor } from '../chartColors'
import { formatDate, formatEur, formatPercent, formatRatio, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import { comparePortfolios } from '../portfolioCompare'
import { dateTime } from '../trading/bars'
import { percentMarks } from '../trading/scale'
import { type Curve, CurveChart, type Level } from './CurveChart'
import { Status } from './Status'
import { Term } from './Term'

type Loaded = { item: PortfolioItem; summary: Portfolio; history: PortfolioHistory }

const INDEX = 'index'
const INDEX_COLOR = 'var(--muted)'
/** Where every curve starts. */
const ZERO: Level[] = [{ value: 0 }]
/** Loaded at the same time: what the server works out at once for one user (back/app/limits.py). */
const AT_ONCE = 3

async function loadAll(items: PortfolioItem[], benchmark: Benchmark): Promise<Loaded[]> {
  const loaded: Loaded[] = []
  for (let i = 0; i < items.length; i += AT_ONCE) {
    const some = items.slice(i, i + AT_ONCE).map(async (item) => {
      // The summary first: it fills the pending orders.
      const summary = await api.portfolio(benchmark, item.id)
      return { item, summary, history: await api.portfolioHistory(benchmark, item.id) }
    })
    loaded.push(...(await Promise.all(some)))
  }
  return loaded
}

/** The simulator's portfolios side by side: their curves on one chart, then their figures, best first. */
export function PortfolioComparison({
  items,
  benchmark,
  refreshKey,
  pro,
  onOpen,
}: {
  items: PortfolioItem[]
  benchmark: Benchmark
  /** Another value: loaded again, the figures staying on screen meanwhile. */
  refreshKey: string
  pro: boolean
  onOpen: (id: number) => void
}) {
  const t = useT()
  const { data, error, loading } = useApi(
    `${refreshKey}:${benchmark}:${items.map((i) => i.id).join(',')}`,
    () => loadAll(items, benchmark),
    { keepPrevious: true },
  )
  const [hidden, setHidden] = useState<number[]>([])
  const [common, setCommon] = useState(false)

  const shown = useMemo(() => (data ?? []).filter((d) => !hidden.includes(d.item.id)), [data, hidden])
  const compared = useMemo(() => comparePortfolios(shown.map((d) => d.history), common), [shown, common])
  const times = useMemo(() => compared.dates.map(dateTime), [compared])
  // A portfolio keeps its color whichever others are shown.
  const colorOf = (id: number) => seriesColor(items.findIndex((i) => i.id === id) % SERIES_SLOTS)
  const curves = useMemo<Curve[]>(
    () => [
      { id: INDEX, values: compared.index, color: INDEX_COLOR, width: 1 },
      ...shown.map((d, i): Curve => ({ id: String(d.item.id), values: compared.curves[i].values, color: colorOf(d.item.id), width: 2 })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [compared, shown],
  )

  if (!data) return <Status loading={loading} error={error} />

  const nameOf = (item: PortfolioItem) => item.name ?? t.portfolio.mainName
  const indexName = BENCHMARKS[data[0]?.history.benchmark_key ?? benchmark]
  const lastStart = shown.map((d) => d.item.started_on).toSorted().at(-1)
  const sameStart = shown.every((d) => d.item.started_on === lastStart)
  const rows = shown.map((d, i) => ({ ...d, ...compared.curves[i] })).sort((a, b) => b.change - a.change)
  const toggle = (id: number) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))

  return (
    <>
      <Status error={error} />
      <section className="panel book-curve">
        <h2 className="sr-only">{t.portfolio.compareTitle}</h2>
        <div className="sim-compare-head">
          <div className="chart-legend" role="group" aria-label={t.portfolio.compareWhich}>
            {data.map(({ item }) => {
              const on = !hidden.includes(item.id)
              return (
                <button
                  key={item.id}
                  type="button"
                  className="link"
                  aria-pressed={on}
                  disabled={on && shown.length === 1}
                  onClick={() => toggle(item.id)}
                >
                  <span className="swatch" style={{ background: colorOf(item.id) }} /> {nameOf(item)}
                </button>
              )
            })}
            <span className="muted">
              <span className="swatch" style={{ background: INDEX_COLOR }} /> {indexName}
            </span>
          </div>
          {!sameStart && lastStart && (
            <div className="segmented" role="group" aria-label={t.portfolio.comparePeriod}>
              <button type="button" aria-pressed={!common} onClick={() => setCommon(false)}>
                {t.portfolio.compareOwnStart}
              </button>
              <button type="button" aria-pressed={common} onClick={() => setCommon(true)}>
                {t.portfolio.compareSince(formatDate(lastStart))}
              </button>
            </div>
          )}
        </div>
        {times.length < 2 ? (
          <p className="muted">{t.portfolioChart.tooEarly}</p>
        ) : (
          <CurveChart
            className="perf-chart-plot"
            times={times}
            curves={curves}
            levels={ZERO}
            viewKey={`${common}|${benchmark}|${shown.map((d) => d.item.id).join(',')}`}
            marks={percentMarks}
            tooltip={(i) => (
              <div className="chart-tooltip chart-tooltip-list">
                <div className="muted">{formatDate(compared.dates[i])}</div>
                {[
                  { id: INDEX, name: indexName, color: INDEX_COLOR, value: compared.index[i] },
                  ...shown.map((d, n) => ({
                    id: String(d.item.id),
                    name: nameOf(d.item),
                    color: colorOf(d.item.id),
                    value: compared.curves[n].values[i],
                  })),
                ]
                  .filter((line) => line.value != null)
                  .sort((a, b) => b.value! - a.value!)
                  .map((line) => (
                    <div key={line.id}>
                      <span className="swatch" style={{ background: line.color }} /> {line.name}
                      <strong className={trendClass(line.value)}>{formatPercent(line.value)}</strong>
                    </div>
                  ))}
              </div>
            )}
          />
        )}
      </section>

      <section className="book-section">
        <div className="table-wrap">
          <table className="data book-dense sim-compare-table">
            <thead>
              <tr>
                <th className="left">{t.portfolio.which}</th>
                <th className="hide-mobile">{t.portfolio.total}</th>
                <th>{t.portfolio.performance}</th>
                <th>
                  <Term id="index">{t.portfolio.benchmark(indexName)}</Term>
                </th>
                {pro && <th className="hide-mobile">{t.real.riskDrawdown}</th>}
                {pro && (
                  <th className="hide-mobile">
                    <Term id="cash">{t.portfolio.cash}</Term>
                  </th>
                )}
                {pro && <th className="hide-mobile">{t.portfolio.positions}</th>}
                {pro && (
                  <th className="hide-mobile">
                    <Term id="realized">{t.portfolio.realized}</Term>
                  </th>
                )}
                {pro && (
                  <th className="hide-mobile">
                    <Term id="winRate">{t.portfolio.journalWinRate}</Term>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ item, summary, change, gain, index, drawdown }) => (
                <tr key={item.id}>
                  <td className="left">
                    <button type="button" className="link sim-compare-name" onClick={() => onOpen(item.id)}>
                      <span className="swatch" style={{ background: colorOf(item.id) }} /> {nameOf(item)}
                    </button>
                    <div className="mobile-only">{formatEur(summary.total)}</div>
                    <div className="muted small wrap">
                      {t.portfolio.startedWith(formatEur(item.initial_cash), formatDate(item.started_on))}
                    </div>
                  </td>
                  <td className="hide-mobile">{formatEur(summary.total)}</td>
                  <td className={trendClass(change)}>
                    <strong>{formatPercent(change)}</strong>
                    <div className="small">{formatEur(gain)}</div>
                  </td>
                  <td>
                    {formatPercent(index)}
                    {index != null && <Gap by={change - index} />}
                  </td>
                  {pro && <td className={`hide-mobile ${trendClass(drawdown)}`}>{formatPercent(drawdown)}</td>}
                  {pro && <td className="hide-mobile">{formatEur(summary.available)}</td>}
                  {pro && <td className="hide-mobile">{summary.positions.length}</td>}
                  {pro && (
                    <td className={`hide-mobile ${trendClass(summary.realized)}`}>
                      {formatEur(summary.realized)}
                      <div className="muted small">{t.portfolio.feeLine(formatEur(summary.fees))}</div>
                    </td>
                  )}
                  {pro && (
                    <td className="hide-mobile">
                      {formatRatio(summary.journal.win_rate)}
                      {summary.journal.trades > 0 && (
                        <div className="muted small">
                          {summary.journal.wins} / {summary.journal.trades}
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pro && common && !sameStart && <p className="muted small hide-mobile">{t.portfolio.compareWhole}</p>}
      </section>
      <footer className="book-foot">
        <p className="muted small">{t.trading.disclaimer}</p>
      </footer>
    </>
  )
}

/** How far ahead of the index, or behind it: a gap between percentages, so in points. */
function Gap({ by }: { by: number }) {
  const t = useT()
  const rounded = Math.round(by * 10) / 10 || 0
  const figure = Math.abs(rounded).toLocaleString(intlTag(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return (
    <div className={`small ${trendClass(rounded)}`}>
      {rounded > 0 ? '+' : rounded < 0 ? '−' : ''}
      {t.portfolio.points(figure, Math.abs(rounded) >= 2)}
    </div>
  )
}
