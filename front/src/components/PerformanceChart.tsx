import { type ReactNode, useMemo, useState } from 'react'
import { api, type Performance, type Period } from '../api'
import { useApi } from '../hooks/useApi'
import { dateTime } from '../trading/bars'
import { percentMarks } from '../trading/scale'
import { type Curve, CurveChart, type Level } from './CurveChart'
import { formatDate, formatPercent, trendClass } from '../format'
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
  controls?: ReactNode
}

/** Where every curve starts. */
const ZERO: Level[] = [{ value: 0 }]

/**
 * Cumulative change (EUR, %) of several instruments over a period, on one shared axis.
 * Reusable: the watchlist chart today, the comparator later.
 */
export function PerformanceChart({ symbols, data, period, onPeriodChange, colorOf, together = false, active: brought = null, controls }: Props) {
  const t = useT()
  const key = `${symbols.join(',')}|${period}`
  // Counts the clicks on a period: the one shown comes back to its starting view.
  const [visit, setVisit] = useState(0)
  // The history before the period, once the visitor scrolls back or zooms out to its start.
  const [wanted, setWanted] = useState<string | null>(null)
  const past = useApi(wanted === key ? key : null, () => api.performance(symbols, period, true))
  const narrow = data.data
  const series = useMemo(() => {
    const shown = narrow?.series ?? []
    const all = past.data?.series
    return all ? shown.map((s) => all.find((o) => o.symbol === s.symbol) ?? s) : shown
  }, [narrow, past.data])
  // Both answers count from the same day: the longer one replaces the other as it is.
  const whole = Boolean(past.data && series.every((s) => past.data!.series.includes(s)))
  const perf = whole ? past.data : narrow
  const times = useMemo(() => (perf?.dates ?? []).map(dateTime), [perf])
  const start = narrow?.dates.length && perf ? Math.max(0, perf.dates.findIndex((d) => d >= narrow.dates[0])) : 0
  const curves = useMemo<Curve[]>(
    () =>
      (whole ? series : (narrow?.series ?? [])).map((s) => ({
        id: s.symbol,
        values: s.values,
        color: colorOf(s.symbol),
        width: brought === s.symbol ? 3 : 2,
        faded: brought !== null && brought !== s.symbol,
      })),
    // A stock keeps its color as long as it is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [series, whole, narrow, brought],
  )
  const errors = Object.entries(narrow?.errors ?? {})

  return (
    <section className="perf-chart">
      <div className="toolbar">
        <div className="segmented" role="group" aria-label={t.perfChart.label}>
          {PERIODS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === period}
              onClick={() => {
                onPeriodChange(id)
                setVisit((n) => n + 1)
              }}
            >
              {t.ranges.short[id]}
            </button>
          ))}
        </div>
        {controls}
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

      {times.length > 0 && (
        <CurveChart
          className="perf-chart-plot"
          busy={data.loading}
          times={times}
          curves={curves}
          levels={ZERO}
          start={start}
          viewKey={`${key}|${visit}`}
          marks={percentMarks}
          more={!whole && !past.error}
          onMore={() => setWanted(key)}
          onReset={() => setWanted(null)}
          tooltip={(i, near) => {
            const date = perf!.dates[i]
            if (together) {
              const values = series
                .map((s) => ({ symbol: s.symbol, value: s.values[i] }))
                .filter((v): v is { symbol: string; value: number } => v.value !== null)
                .sort((a, b) => b.value - a.value)
              return (
                <div className="chart-tooltip chart-tooltip-list">
                  <div className="muted">{formatDate(date)}</div>
                  {values.map((v) => (
                    <div key={v.symbol}>
                      <span className="swatch" style={{ background: colorOf(v.symbol) }} /> {v.symbol}
                      <strong className={trendClass(v.value)}>{formatPercent(v.value)}</strong>
                    </div>
                  ))}
                </div>
              )
            }
            const s = series.find((one) => one.symbol === near)
            if (!s) return null
            return (
              <div className="chart-tooltip">
                <div className="muted">{formatDate(date)}</div>
                <div>
                  <span className="swatch" style={{ background: colorOf(s.symbol) }} />
                  <strong>{s.symbol}</strong> {s.name ?? ''}
                </div>
                <strong>{formatPercent(s.values[i])}</strong>
              </div>
            )
          }}
        />
      )}
    </section>
  )
}
