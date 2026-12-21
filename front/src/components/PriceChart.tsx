import { isProMode, useProMode } from '../hooks/useProMode'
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
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import { Status } from './Status'

import { type Bar, dateTime, dedupe, localTime, weekTime } from '../trading/bars'
import { CandleChart } from './CandleChart'
import { INDICATORS, type IndicatorId } from '../trading/indicators'
import { setDefaultView, storedRange, storedView as savedView } from '../hooks/useSettings'

type RangeId = '1D' | '5D' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | '5Y' | 'MAX'

const RANGES: RangeId[] = ['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'MAX']

/** Length of one bar (candle, or point of the line). */
type Step = '1m' | '5m' | '15m' | '60m' | '1d' | '1wk' | '1mo'
type StepOption = { step: Step; remote: ChartRange | null } // null: the stored daily history

const long = (r: RangeId): StepOption[] => [
  { step: '60m', remote: `${r}_60m` },
  { step: '1d', remote: null },
  { step: '1wk', remote: `${r}_1wk` },
]
/** The bar lengths pro mode offers on each period (the chart API's ranges, see services/chart). */
const STEPS: Record<RangeId, StepOption[]> = {
  '1D': [
    { step: '1m', remote: '1D_1m' },
    { step: '5m', remote: '1D' },
    { step: '15m', remote: '1D_15m' },
  ],
  '5D': [
    { step: '1m', remote: '5D_1m' },
    { step: '5m', remote: '5D_5m' },
    { step: '15m', remote: '5D' },
    { step: '60m', remote: '5D_60m' },
  ],
  '1M': [
    { step: '15m', remote: '1M_15m' },
    { step: '60m', remote: '1M' },
    { step: '1d', remote: null },
  ],
  '3M': long('3M'),
  '6M': long('6M'),
  YTD: long('YTD'),
  '1Y': long('1Y'),
  '5Y': [
    { step: '1d', remote: null },
    { step: '1wk', remote: '5Y_1wk' },
    { step: '1mo', remote: '5Y_1mo' },
  ],
  MAX: [
    { step: '1wk', remote: 'MAX' },
    { step: '1mo', remote: 'MAX_1mo' },
  ],
}
/** The bar length outside pro mode (and its starting point). */
const DEFAULT_STEP: Record<RangeId, Step> = {
  '1D': '5m',
  '5D': '15m',
  '1M': '1d',
  '3M': '1d',
  '6M': '1d',
  YTD: '1d',
  '1Y': '1d',
  '5Y': '1d',
  MAX: '1wk',
}
const INTRADAY_STEPS: Step[] = ['1m', '5m', '15m', '60m']

/** Axis and tooltip dates in the site's language (built per render: the language can change). */
function dateFormats(tag: string) {
  return {
    dayShort: new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short' }),
    monthYear: new Intl.DateTimeFormat(tag, { month: 'short', year: 'numeric' }),
    year: new Intl.DateTimeFormat(tag, { year: 'numeric' }),
    dayTime: new Intl.DateTimeFormat(tag, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
    }),
  }
}

type View = 'line' | 'candles'

/** Stored choice of line or candlesticks (kept from one stock page to the next). */
function storedView(): View {
  try {
    const stored = savedView()
    // Pro mode starts on candlesticks until a view is picked.
    if (stored == null) return isProMode() ? 'candles' : 'line'
    return stored === 'candles' ? 'candles' : 'line'
  } catch {
    return 'line'
  }
}

type Point = { t: string; value: number; local: number }

type Series = {
  points: Point[]
  /** Close the change is measured from (previous session for 1D, the close before the range). */
  base: number | null
  /** Daily ranges: the same base in the stock's currency (to show both changes). */
  baseLocal?: number | null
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
  return {
    points,
    base: before?.value ?? points[0]?.value ?? null,
    baseLocal: before?.local ?? points[0]?.local ?? null,
    inEur: true,
  }
}

/** Daily bars of the range in the stock's currency, today's price closing the last one. */
function dailyBars(history: HistoryPoint[], live: LiveQuote | null, range: RangeId): Bar[] {
  const last = history[history.length - 1]
  if (!last) return []
  const all: Bar[] = history.map((p) => ({
    time: dateTime(p.date),
    open: p.open_local,
    high: p.high_local,
    low: p.low_local,
    close: p.close_local,
    volume: p.volume,
  }))
  if (live && live.session_date === last.date) {
    const bar = all[all.length - 1]
    const price = live.price_local
    all[all.length - 1] = {
      ...bar,
      close: price,
      high: Math.max(bar.high, price),
      low: Math.min(bar.low, price),
      // The session's volume as the page header shows it (the stored bar may lag behind).
      volume: live.volume ?? bar.volume,
    }
  }
  const start = rangeStart(range, last.date)
  return start ? all.filter((b) => b.time >= dateTime(start)) : all
}

type Props = {
  symbol: string
  currency: string | null
  history: HistoryPoint[]
  live: LiveQuote | null
}

const INDICATORS_KEY = 'priceChart.indicators'

function storedIndicators(): IndicatorId[] {
  try {
    const saved = localStorage.getItem(INDICATORS_KEY)?.split(',') ?? []
    return INDICATORS.filter((i) => saved.includes(i))
  } catch {
    return []
  }
}

export function PriceChart({ symbol, currency, history, live }: Props) {
  const t = useT()
  const tag = intlTag()
  const { dayShort, monthYear, year, dayTime } = useMemo(() => dateFormats(tag), [tag])
  const narrow = useMediaQuery('(max-width: 767px)')
  // The settings page's default period (1 year otherwise).
  const [range, setRange] = useState<RangeId>(storedRange)
  const [view, setView] = useState<View>(storedView)
  function toggleView() {
    const next = view === 'line' ? 'candles' : 'line'
    setView(next)
    setDefaultView(next)
  }
  // Pro mode: a choice of bar lengths on each period (the default one otherwise).
  const pro = useProMode()
  const [steps, setSteps] = useState<Partial<Record<RangeId, Step>>>({})
  const step = (pro && steps[range]) || DEFAULT_STEP[range]
  // Pro mode, candlesticks: the indicators drawn (kept for the next visits).
  const [indicators, setIndicators] = useState<IndicatorId[]>(storedIndicators)
  function toggleIndicator(id: IndicatorId) {
    const next = indicators.includes(id) ? indicators.filter((i) => i !== id) : [...indicators, id]
    setIndicators(next)
    try {
      localStorage.setItem(INDICATORS_KEY, next.join(','))
    } catch {
      // private browsing: kept for this page only
    }
  }
  const remote = STEPS[range].find((o) => o.step === step)?.remote ?? null
  const intradayBars = INTRADAY_STEPS.includes(step)
  // Today's chart follows the session: refetched every 2 minutes (every minute at 1-minute bars).
  const tick = usePolling(step === '1m' ? 60_000 : 120_000, range === '1D')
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

  const bars = useMemo<Bar[] | null>(() => {
    if (view !== 'candles') return null
    if (!remote) return dailyBars(history, live, range)
    const c = chart.data
    if (!c || c.range !== remote || c.symbol !== symbol) return null
    const stamp = intradayBars ? localTime : weekTime
    return dedupe(
      c.points.map((p) => ({
        time: stamp(p.time),
        open: p.open_local,
        high: p.high_local,
        low: p.low_local,
        close: p.close_local,
        volume: p.volume,
      })),
    )
  }, [view, remote, intradayBars, history, live, range, chart.data, symbol])

  const points = series?.points ?? []
  const last = points[points.length - 1]
  // Candlesticks are in the stock's currency: their change too, from the same reference close.
  const candleBase = useMemo(() => {
    if (!bars?.length) return null
    if (range === '1D') return chart.data?.previous_close_local ?? bars[0].open
    if (remote) return bars[0].open
    const i = history.findIndex((p) => dateTime(p.date) >= bars[0].time)
    return i > 0 ? history[i - 1].close_local : bars[0].open
  }, [bars, range, remote, chart.data, history])
  const lastBar = bars?.[bars.length - 1]
  const change =
    view === 'candles'
      ? candleBase && lastBar ? (lastBar.close / candleBase - 1) * 100 : null
      : series?.base && last ? (last.value / series.base - 1) * 100 : null
  // Daily ranges of a foreign stock: the change in the other currency too (the exchange-rate effect).
  const otherChange = (() => {
    if (remote || !series || !currency || currency === 'EUR' || !last) return null
    if (view === 'candles') return series.base ? { pct: (last.value / series.base - 1) * 100, cur: 'EUR' } : null
    return series.baseLocal ? { pct: (last.local / series.baseLocal - 1) * 100, cur: currency } : null
  })()
  const color = change == null || change >= 0 ? 'var(--up)' : 'var(--down)'
  const money = (v: number) => (series?.inEur ? formatEur(v) : formatLocal(v, currency))
  const intraday = intradayBars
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
    if (range === '5D' || range === '1M') return dayShort.format(new Date(t))
    if (range === 'MAX') return year.format(new Date(t))
    if (range === '5Y') return monthYear.format(new Date(t))
    return formatDate(t)
  }

  function tooltipLabel(time: string) {
    if (intraday) return dayTime.format(new Date(time))
    if (step === '1wk') return t.priceChart.weekOf(formatDate(time))
    return formatDate(time)
  }

  return (
    <section className="panel price-chart">
      <div className="price-chart-head">
        <div>
          <h2>
            {view === 'candles' || (series && !series.inEur) ? t.priceChart.inQuoteCurrency(currency ?? t.stock.localCurrency) : t.priceChart.inEur}
          </h2>
          {change != null && (
            <span className={trendClass(change)}>
              <strong>{formatPercent(change)}</strong> {t.ranges.period[range]}
              {otherChange && (
                <span className="muted small" title={t.priceChart.fxEffect}>
                  {' '}
                  {t.priceChart.changeIn(formatPercent(otherChange.pct), otherChange.cur)}
                </span>
              )}
            </span>
          )}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={view === 'candles'}
          aria-label={t.priceChart.candleSwitch}
          className="view-switch"
          onClick={toggleView}
        >
          <span className={view === 'line' ? 'on' : ''}>{t.priceChart.lineView}</span>
          <span className={view === 'candles' ? 'on' : ''}>{t.chart.candles}</span>
        </button>
        <div className="segmented range-picker" role="group" aria-label={t.priceChart.label}>
          {RANGES.map((id) => (
            <button
              key={id}
              type="button"
              title={t.ranges.title[id]}
              aria-pressed={id === range}
              onClick={() => setRange(id)}
            >
              {t.ranges.short[id]}
            </button>
          ))}
        </div>
        {pro && (
          <div className="segmented" role="group" aria-label={t.priceChart.stepLabel}>
            {STEPS[range].map(({ step: s }) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === step}
                onClick={() => setSteps((prev) => ({ ...prev, [range]: s }))}
              >
                {t.priceChart.steps[s]}
              </button>
            ))}
          </div>
        )}
      </div>
      {pro && view === 'candles' && (
        <div className="segmented indicator-picker" role="group" aria-label={t.priceChart.indicatorsLabel}>
          {INDICATORS.map((id) => (
            <button
              key={id}
              type="button"
              title={t.priceChart.indicatorTitle[id]}
              aria-pressed={indicators.includes(id)}
              onClick={() => toggleIndicator(id)}
            >
              {t.priceChart.indicator[id]}
            </button>
          ))}
        </div>
      )}

      {remote && (
        <Status loading={!series && chart.loading} error={chart.error} loadingText={t.priceChart.loading} />
      )}
      {(view === 'candles' ? bars && bars.length < 2 : series && points.length < 2) && (
        <p className="muted">{t.priceChart.notEnough}</p>
      )}
      {view === 'candles' && bars && bars.length >= 2 && (
        <CandleChart
          bars={bars}
          currency={currency}
          intraday={intraday}
          weekly={step === '1wk'}
          indicators={pro ? indicators : []}
        />
      )}
      {view === 'line' && series && points.length >= 2 && (
        <div className="price-chart-plot">
        <ResponsiveContainer width="100%" height="100%">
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
              fontSize={12}
            />
            <YAxis
              domain={['auto', 'auto']}
              tickFormatter={(v: number) => money(v)}
              width={narrow ? 64 : 96}
              stroke="var(--muted)"
              tickLine={false}
              axisLine={false}
              fontSize={12}
            />
            {range === '1D' && series.base != null && (
              <ReferenceLine
                y={series.base}
                // Widen the scale to show it even when the day trades entirely above or below.
                ifOverflow="extendDomain"
                stroke="var(--muted)"
                strokeDasharray="4 4"
                label={{ value: t.priceChart.previousClose, position: 'insideTopLeft', fill: 'var(--muted)', fontSize: 12 }}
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
        </div>
      )}
      {intraday && series && view === 'line' && (
        <p className="muted small">{t.priceChart.note}</p>
      )}
    </section>
  )
}
