import { useMemo, useState } from 'react'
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
import type { Performance, Period } from '../api'
import { percentTicks } from '../chartTicks'
import { formatDate, formatPercent, formatPercentAxis, trendClass } from '../format'
import { coded } from '../i18n/errors'
import { useT } from '../i18n/context'
import { Status } from './Status'

const PERIODS: Period[] = ['1M', '6M', '1Y', '5Y']

type Props = {
  symbols: string[]
  /** The curves of `symbols`; those of the previous choice while the new ones load. */
  data: { data?: Performance; loading: boolean; error?: string }
  period: Period
  onPeriodChange: (period: Period) => void
  /** CSS color of each symbol's line (colors follow the symbol, not its position). */
  colorOf: (symbol: string) => string
  /** A comparison: the tooltip gives every stock on the pointed day, best first. */
  together?: boolean
  /** The curve to bring forward (its stock is pointed at elsewhere on the page). */
  active?: string | null
}

type Row = { date: string } & Record<string, number | null | string>

/**
 * Cumulative change (EUR, %) of several instruments over a period, on one shared axis.
 * Reusable: the watchlist chart today, the comparator later.
 */
export function PerformanceChart({ symbols, data, period, onPeriodChange, colorOf, together = false, active: brought = null }: Props) {
  const t = useT()
  const [hovered, setHovered] = useState<number | null>(null)

  // Recharts reads dotted keys as paths ("MC.PA"), so series are keyed by index.
  const rows = useMemo<Row[]>(() => {
    const perf = data.data
    if (!perf) return []
    return perf.dates.map((date, i) => {
      const row: Row = { date }
      perf.series.forEach((s, j) => {
        row[`s${j}`] = s.values[i]
      })
      return row
    })
  }, [data.data])

  const series = data.data?.series ?? []
  const ticks = useMemo(
    () => percentTicks((data.data?.series ?? []).flatMap((s) => s.values.filter((v) => v !== null))),
    [data.data],
  )
  const errors = Object.entries(data.data?.errors ?? {})

  return (
    <section className="perf-chart">
      <div className="toolbar">
        <div className="segmented" role="group" aria-label={t.perfChart.label}>
          {PERIODS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === period}
              onClick={() => onPeriodChange(id)}
            >
              {t.ranges.short[id]}
            </button>
          ))}
        </div>
        <span className="muted">{t.perfChart.axis}</span>
      </div>

      {symbols.length === 0 && <p className="muted">{t.perfChart.pickOne}</p>}
      <Status loading={data.loading && !data.data} error={data.error} />
      {errors.length > 0 && (
        <p className="error">
          {errors.map(([symbol, reason]) => t.perfChart.error(symbol, coded({ code: reason, message: reason }))).join(' · ')}
        </p>
      )}

      {series.length > 0 && (
        <div className="chart-legend mobile-only-flex">
          {series.map((s) => (
            <span key={s.symbol}>
              <span className="swatch" style={{ background: colorOf(s.symbol) }} /> {s.symbol}
            </span>
          ))}
        </div>
      )}

      {rows.length > 0 && (
        <div className="perf-chart-plot" aria-busy={data.loading} onMouseLeave={() => setHovered(null)}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 8, right: 16, bottom: together ? 0 : 8, left: 8 }}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={formatDate}
                minTickGap={60}
                stroke="var(--muted)"
                tickLine={false}
              />
              <YAxis
                tickFormatter={formatPercentAxis}
                ticks={ticks}
                domain={[ticks[0], ticks[ticks.length - 1]]}
                interval={0}
                width={64}
                stroke="var(--muted)"
                tickLine={false}
                axisLine={false}
              />
              <ReferenceLine y={0} stroke="var(--muted)" />
              <Tooltip
                cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
                content={({ active, payload, label }) => {
                  if (together) {
                    const row = active ? rows.find((r) => r.date === label) : undefined
                    if (!row) return null
                    const values = series
                      .map((s, j) => ({ symbol: s.symbol, value: row[`s${j}`] }))
                      .filter((v): v is { symbol: string; value: number } => typeof v.value === 'number')
                      .sort((a, b) => b.value - a.value)
                    return (
                      <div className="chart-tooltip chart-tooltip-list">
                        <div className="muted">{formatDate(String(label))}</div>
                        {values.map((v) => (
                          <div key={v.symbol}>
                            <span className="swatch" style={{ background: colorOf(v.symbol) }} /> {v.symbol}
                            <strong className={trendClass(v.value)}>{formatPercent(v.value)}</strong>
                          </div>
                        ))}
                      </div>
                    )
                  }
                  if (!active || hovered === null || !payload) return null
                  const s = series[hovered]
                  const item = payload.find((p) => p.dataKey === `s${hovered}`)
                  if (!s || !item || item.value == null) return null
                  return (
                    <div className="chart-tooltip">
                      <div className="muted">{formatDate(String(label))}</div>
                      <div>
                        <span className="swatch" style={{ background: colorOf(s.symbol) }} />
                        <strong>{s.symbol}</strong> {s.name ?? ''}
                      </div>
                      <strong>{formatPercent(Number(item.value))}</strong>
                    </div>
                  )
                }}
              />
              {series.map((s, j) => (
                <Line
                  key={s.symbol}
                  dataKey={`s${j}`}
                  name={s.symbol}
                  stroke={colorOf(s.symbol)}
                  strokeWidth={brought === s.symbol ? 3 : 2}
                  strokeOpacity={brought && brought !== s.symbol ? 0.22 : 1}
                  dot={false}
                  activeDot={hovered === j ? { r: 4 } : false}
                  isAnimationActive={false}
                  connectNulls={false}
                />
              ))}
              {/* Wide invisible copies of each line: the hover target for "which curve". */}
              {series.map((s, j) => (
                <Line
                  key={`${s.symbol}-hit`}
                  dataKey={`s${j}`}
                  stroke="transparent"
                  strokeWidth={14}
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                  legendType="none"
                  onMouseEnter={() => setHovered(j)}
                  onMouseLeave={() => setHovered(null)}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}
