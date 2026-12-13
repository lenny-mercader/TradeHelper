import { useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api, type ChartRange, type HistoryPoint, type LiveQuote } from '../api'
import { formatDate, formatEur, formatLocal, formatPercent, formatTime, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { usePolling } from '../hooks/usePolling'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { Status } from './Status'

type RangeId = '1D' | '5D' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | '5Y' | 'MAX'

const RANGES: { id: RangeId; label: string; title: string }[] = [
  { id: '1D', label: '1J', title: 'Aujourd’hui (toutes les 5 minutes)' },
  { id: '5D', label: '5J', title: '5 dernières séances (toutes les 15 minutes)' },
  { id: '1M', label: '1M', title: '1 mois' },
  { id: '3M', label: '3M', title: '3 mois' },
  { id: '6M', label: '6M', title: '6 mois' },
  { id: 'YTD', label: 'YTD', title: 'Depuis le 1er janvier' },
  { id: '1Y', label: '1A', title: '1 an' },
  { id: '5Y', label: '5A', title: '5 ans' },
  { id: 'MAX', label: 'Max', title: 'Depuis l’introduction en bourse (chaque semaine)' },
]

const PERIOD_TEXT: Record<RangeId, string> = {
  '1D': 'aujourd’hui',
  '5D': 'sur 5 jours',
  '1M': 'sur 1 mois',
  '3M': 'sur 3 mois',
  '6M': 'sur 6 mois',
  YTD: 'depuis le 1er janvier',
  '1Y': 'sur 1 an',
  '5Y': 'sur 5 ans',
  MAX: 'depuis l’introduction',
}

const REMOTE: Partial<Record<RangeId, ChartRange>> = { '1D': '1D', '5D': '5D', MAX: 'MAX' }

const dayShort = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const monthYear = new Intl.DateTimeFormat('fr-FR', { month: 'short', year: 'numeric' })
const year = new Intl.DateTimeFormat('fr-FR', { year: 'numeric' })
const dayTime = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

type Point = { t: string; value: number; local: number }

type Series = {
  points: Point[]
  /** Close the change is measured from (previous session for 1D, the close before the range). */
  base: number | null
  inEur: boolean
}

/** Start of a daily range, counted back from the last session. */
function rangeStart(range: RangeId, last: string): string | null {
  const d = new Date(`${last}T00:00:00Z`)
  switch (range) {
    case '1M':
      d.setUTCMonth(d.getUTCMonth() - 1)
      break
    case '3M':
      d.setUTCMonth(d.getUTCMonth() - 3)
      break
    case '6M':
      d.setUTCMonth(d.getUTCMonth() - 6)
      break
    case 'YTD':
      return `${last.slice(0, 4)}-01-01`
    case '1Y':
      d.setUTCFullYear(d.getUTCFullYear() - 1)
      break
    default:
      return null // 5Y: the whole stored history
  }
  return d.toISOString().slice(0, 10)
}

/** Daily closes (EUR) of the range, with today's intraday price as the last point. */
function dailySeries(history: HistoryPoint[], live: LiveQuote | null, range: RangeId): Series {
  const all: Point[] = history
    .filter((p) => p.close !== null)
    .map((p) => ({ t: p.date, value: p.close as number, local: p.close_local }))
  if (live?.price != null && all.length) {
    const last = all[all.length - 1]
    const point = { t: live.session_date, value: live.price, local: live.price_local }
    if (last.t === live.session_date) all[all.length - 1] = point
    else if (live.session_date > last.t) all.push(point)
  }
  if (!all.length) return { points: [], base: null, inEur: true }
  const start = rangeStart(range, all[all.length - 1].t)
  const from = start ? all.findIndex((p) => p.t >= start) : 0
  const points = from >= 0 ? all.slice(from) : []
  const before = from > 0 ? all[from - 1] : null
  return { points, base: before?.value ?? points[0]?.value ?? null, inEur: true }
}

type Props = {
  symbol: string
  currency: string | null
  history: HistoryPoint[]
  live: LiveQuote | null
}

export function PriceChart({ symbol, currency, history, live }: Props) {
  const narrow = useMediaQuery('(max-width: 767px)')
  const [range, setRange] = useState<RangeId>('1Y')
  const remote = REMOTE[range]
  // Today's chart follows the session: refetched every 2 minutes (the server caches as long).
  const tick = usePolling(120_000, range === '1D')
  const chart = useApi(remote ? `${symbol}:${remote}:${range === '1D' ? tick : 0}` : null, () =>
    api.chart(symbol, remote!),
  { keepPrevious: true })

  const series = useMemo<Series | null>(() => {
    if (!remote) return dailySeries(history, live, range)
    const c = chart.data
    // keepPrevious may still hold another stock's or range's chart: wait for the right one.
    if (!c || c.range !== remote || c.symbol !== symbol) return null
    const points = c.points
      .map((p) => ({ t: p.time, value: c.in_eur ? p.close : p.close_local, local: p.close_local }))
      .filter((p): p is Point => p.value !== null)
    const base = range === '1D' ? c.previous_close : (points[0]?.value ?? null)
    return { points, base, inEur: c.in_eur }
  }, [remote, history, live, range, chart.data, symbol])

  const points = series?.points ?? []
  const last = points[points.length - 1]
  const change = series?.base && last ? (last.value / series.base - 1) * 100 : null
  const color = change == null || change >= 0 ? 'var(--up)' : 'var(--down)'
  const money = (v: number) => (series?.inEur ? formatEur(v) : formatLocal(v, currency))
  const intraday = range === '1D' || range === '5D'
  // 5D: one tick at the first bar of each session (the date alone would repeat otherwise).
  const sessionTicks =
    range === '5D'
      ? points.flatMap((p, i) =>
          i === 0 || dayShort.format(new Date(p.t)) !== dayShort.format(new Date(points[i - 1].t))
            ? [i]
            : [],
        )
      : undefined

  function tickLabel(i: number) {
    const t = points[i]?.t
    if (!t) return ''
    if (range === '1D') return formatTime(t)
    if (range === '5D') return dayShort.format(new Date(t))
    if (range === 'MAX') return year.format(new Date(t))
    if (range === '5Y') return monthYear.format(new Date(t))
    return formatDate(t)
  }

  function tooltipLabel(t: string) {
    if (intraday) return dayTime.format(new Date(t))
    if (range === 'MAX') return `Semaine du ${formatDate(t)}`
    return formatDate(t)
  }

  return (
    <section className="panel price-chart">
      <div className="price-chart-head">
        <div>
          <h2>
            Cours en {series && !series.inEur ? `${currency ?? 'devise locale'} (devise de cotation)` : 'EUR'}
          </h2>
          {change != null && (
            <span className={trendClass(change)}>
              <strong>{formatPercent(change)}</strong> {PERIOD_TEXT[range]}
            </span>
          )}
        </div>
        <div className="segmented range-picker" role="group" aria-label="Période du graphique">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              title={r.title}
              aria-pressed={r.id === range}
              onClick={() => setRange(r.id)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {remote && (
        <Status loading={!series && chart.loading} error={chart.error} loadingText="Chargement du graphique…" />
      )}
      {series && points.length < 2 && (
        <p className="muted">Pas assez de données pour cette période.</p>
      )}
      {series && points.length >= 2 && (
        <ResponsiveContainer width="100%" height={340}>
          <AreaChart data={points.map((p, i) => ({ ...p, i }))} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
            <defs>
              <linearGradient id="price-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.18} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            {/* Index axis: no empty stretches for nights and weekends on intraday ranges. */}
            <XAxis
              dataKey="i"
              type="category"
              tickFormatter={(i: number) => tickLabel(i)}
              ticks={sessionTicks}
              interval={sessionTicks ? 0 : 'preserveStartEnd'}
              minTickGap={56}
              stroke="var(--muted)"
              tickLine={false}
              axisLine={false}
              fontSize={11}
            />
            <YAxis
              domain={['auto', 'auto']}
              tickFormatter={(v: number) => money(v)}
              width={narrow ? 64 : 96}
              stroke="var(--muted)"
              tickLine={false}
              axisLine={false}
              fontSize={11}
            />
            {range === '1D' && series.base != null && (
              <ReferenceLine
                y={series.base}
                // Widen the scale to show it even when the day trades entirely above or below.
                ifOverflow="extendDomain"
                stroke="var(--muted)"
                strokeDasharray="4 4"
                label={{ value: 'Clôture veille', position: 'insideTopLeft', fill: 'var(--muted)', fontSize: 11 }}
              />
            )}
            <Tooltip
              cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null
                const p = payload[0].payload as Point
                return (
                  <div className="chart-tooltip">
                    <div className="muted">{tooltipLabel(p.t)}</div>
                    <strong>{money(p.value)}</strong>
                    {series.inEur && currency && currency !== 'EUR' && (
                      <div className="muted">{formatLocal(p.local, currency)}</div>
                    )}
                  </div>
                )
              }}
            />
            <Area
              type="linear"
              dataKey="value"
              stroke={color}
              fill="url(#price-fill)"
              dot={false}
              activeDot={{ r: 3, strokeWidth: 0, fill: color }}
              strokeWidth={1.5}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
      {intraday && series && (
        <p className="muted small">Cours Yahoo différé jusqu’à 15 min, heures de votre fuseau horaire.</p>
      )}
    </section>
  )
}
