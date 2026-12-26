import { useMemo } from 'react'
import { BENCHMARKS, type PortfolioHistory } from '../api'
import { seriesColor } from '../chartColors'
import { formatDate, formatEur } from '../format'
import { displayCurrency } from '../hooks/useCurrency'
import { dateTime } from '../trading/bars'
import { moneyMarks } from '../trading/scale'
import { type Curve, CurveChart, type Level } from './CurveChart'
import { useT } from '../i18n/context'

const PORTFOLIO_COLOR = seriesColor(0)
const BENCHMARK_COLOR = seriesColor(1)

type Props = {
  history: PortfolioHistory
  /** Dashed line at the starting capital (the simulator); none for the real accounts. */
  initialCash?: number
  /** Legend of the index line; by default "<index> (same starting capital)". */
  benchmarkLabel?: (index: string) => string
  /** Small axis labels, and the index line's latest value beside its name (the portfolio's own is in the page's head). */
  compact?: boolean
}

/** Portfolio value per day, next to the same money put in the chosen index. */
export function PortfolioChart({ history, initialCash, benchmarkLabel, compact }: Props) {
  const t = useT()
  const index = BENCHMARKS[history.benchmark_key ?? 'sp500']
  const { rate } = displayCurrency()
  const times = useMemo(() => history.dates.map(dateTime), [history])
  const curves = useMemo<Curve[]>(
    () => [
      {
        id: 'benchmark',
        values: history.benchmark.map((v) => v && v * rate),
        color: BENCHMARK_COLOR,
        width: compact ? 1 : 2,
      },
      { id: 'mine', values: history.values.map((v) => v * rate), color: PORTFOLIO_COLOR, width: compact ? 3 : 2 },
    ],
    [history, compact, rate],
  )
  const levels = useMemo<Level[]>(
    () => (initialCash == null ? [] : [{ value: initialCash * rate, dashed: true }]),
    [initialCash, rate],
  )

  const latest = history.benchmark.findLast((v) => v != null)

  if (times.length < 2) {
    return (
      <p className="muted">{t.portfolioChart.tooEarly}</p>
    )
  }

  return (
    <>
      <div className="chart-legend">
        <span>
          <span className="swatch" style={{ background: PORTFOLIO_COLOR }} /> {t.portfolioChart.mine}
        </span>
        <span>
          <span className="swatch" style={{ background: BENCHMARK_COLOR }} /> {(benchmarkLabel ?? t.portfolioChart.benchmark)(index)}
          {compact && latest != null && <strong> {formatEur(latest)}</strong>}
        </span>
      </div>
      <CurveChart
        className="perf-chart-plot"
        times={times}
        curves={curves}
        levels={levels}
        viewKey={history.benchmark_key ?? 'sp500'}
        marks={(v) => moneyMarks(v, displayCurrency().currency)}
        tooltip={(i) => (
          <div className="chart-tooltip">
            <div className="muted">{formatDate(history.dates[i])}</div>
            <div>
              <span className="swatch" style={{ background: PORTFOLIO_COLOR }} />
              {t.portfolioChart.mine} : <strong>{formatEur(history.values[i])}</strong>
            </div>
            <div>
              <span className="swatch" style={{ background: BENCHMARK_COLOR }} />
              {index} : <strong>{formatEur(history.benchmark[i])}</strong>
            </div>
          </div>
        )}
      />
    </>
  )
}
