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
import type { PortfolioHistory } from '../api'
import { seriesColor } from '../chartColors'
import { formatDate, formatEur } from '../format'

const PORTFOLIO_COLOR = seriesColor(0)
const BENCHMARK_COLOR = seriesColor(1)

type Props = { history: PortfolioHistory; initialCash: number }

/** Portfolio value per day, next to the same initial cash put in the S&P 500. */
export function PortfolioChart({ history, initialCash }: Props) {
  const rows = useMemo(
    () =>
      history.dates.map((date, i) => ({
        date,
        value: history.values[i],
        benchmark: history.benchmark[i],
      })),
    [history],
  )

  if (rows.length < 2) {
    return (
      <p className="muted">
        La courbe apparaîtra après la première séance qui suit la création du portefeuille.
      </p>
    )
  }

  return (
    <>
      <div className="chart-legend">
        <span>
          <span className="swatch" style={{ background: PORTFOLIO_COLOR }} /> Mon portefeuille
        </span>
        <span>
          <span className="swatch" style={{ background: BENCHMARK_COLOR }} /> S&amp;P 500 (même
          capital de départ)
        </span>
      </div>
      <div className="perf-chart-plot">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={formatDate}
              minTickGap={60}
              stroke="var(--muted)"
              tickLine={false}
            />
            <YAxis
              tickFormatter={(v: number) => formatEur(v)}
              width={96}
              stroke="var(--muted)"
              tickLine={false}
              axisLine={false}
              domain={['auto', 'auto']}
            />
            <ReferenceLine y={initialCash} stroke="var(--muted)" strokeDasharray="3 3" />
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
                      Portefeuille : <strong>{formatEur(row.value)}</strong>
                    </div>
                    <div>
                      <span className="swatch" style={{ background: BENCHMARK_COLOR }} />
                      S&amp;P 500 : <strong>{formatEur(row.benchmark)}</strong>
                    </div>
                  </div>
                )
              }}
            />
            <Line
              dataKey="value"
              stroke={PORTFOLIO_COLOR}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="benchmark"
              stroke={BENCHMARK_COLOR}
              strokeWidth={2}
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
