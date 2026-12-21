import { useMemo } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { BENCHMARKS, type PortfolioHistory } from '../api'
import { seriesColor } from '../chartColors'
import { formatDate, formatEur, formatEurRound } from '../format'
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
  const rows = useMemo(
    () =>
      history.dates.map((date, i) => ({
        date,
        value: history.values[i],
        benchmark: history.benchmark[i],
      })),
    [history],
  )

  const latest = history.benchmark.findLast((v) => v != null)
  // Cents on the axis only when the curves move within a few euros.
  const all = [...history.values, ...history.benchmark.filter((v) => v != null)]
  const whole = compact && Math.max(...all) - Math.min(...all) >= 8

  if (rows.length < 2) {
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
      <div className="perf-chart-plot">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: compact ? 0 : 8, left: 8 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={formatDate}
              minTickGap={60}
              stroke="var(--muted)"
              tickLine={false}
            />
            <YAxis
              tickFormatter={whole ? formatEurRound : formatEur}
              width={whole ? 64 : compact ? 80 : 96}
              stroke="var(--muted)"
              tickLine={false}
              axisLine={false}
              domain={['auto', 'auto']}
            />
            {initialCash != null && <ReferenceLine y={initialCash} stroke="var(--muted)" strokeDasharray="3 3" />}
            <Tooltip
              cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null
                const row = payload[0].payload as (typeof rows)[number]
                return (
                  <div className="chart-tooltip">
                    <div className="muted">{formatDate(String(label))}</div>
                    <div>
                      <span className="swatch" style={{ background: PORTFOLIO_COLOR }} />
                      {t.portfolioChart.mine} : <strong>{formatEur(row.value)}</strong>
                    </div>
                    <div>
                      <span className="swatch" style={{ background: BENCHMARK_COLOR }} />
                      {index} : <strong>{formatEur(row.benchmark)}</strong>
                    </div>
                  </div>
                )
              }}
            />
            <Line
              dataKey="value"
              stroke={PORTFOLIO_COLOR}
              strokeWidth={compact ? 2.5 : 2}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="benchmark"
              stroke={BENCHMARK_COLOR}
              strokeWidth={compact ? 1.5 : 2}
              dot={false}
              isAnimationActive={false}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}
