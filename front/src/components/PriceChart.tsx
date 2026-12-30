import { isProMode, useProMode } from '../hooks/useProMode'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Estampe } from './Estampe'
import { api, type Chart, type HistoryPoint, type LiveQuote } from '../api'
import { formatDate, formatEur, formatLocal, formatPercent, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { usePolling } from '../hooks/usePolling'
import { Link } from 'react-router'
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import { Status } from './Status'

import {
  type Bar,
  chartBars,
  clean,
  dateTime,
  DEFAULT_STEP,
  INTRADAY_STEPS,
  localTime,
  olderRange,
  type Step,
  STEPS,
  type Timeframe,
  TIMEFRAMES,
  weekTime,
  withOlder,
} from '../trading/bars'
import { displayCurrency } from '../hooks/useCurrency'
import { moneyMarks, readsBetterInLog } from '../trading/scale'
import { CandleChart } from './CandleChart'
import { CurveChart, type Level } from './CurveChart'
import { INDICATORS, type IndicatorId } from '../trading/indicators'
import { setDefaultView, storedRange, storedView as savedView, type Theme } from '../hooks/useSettings'

type RangeId = Timeframe
const RANGES = TIMEFRAMES

/** Tooltip dates of intraday bars, in the site's language. */
const dayTimeFormat = (tag: string) =>
  new Intl.DateTimeFormat(tag, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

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
  /** Index of the first point of the range: the ones before are reached by scrolling back. */
  start: number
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

/** Every daily close (EUR) and where the range starts, with today's intraday price as the last point. */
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
  if (!all.length) return { points: [], start: 0, base: null, inEur: true }
  const start = rangeStart(range, all[all.length - 1].t)
  const from = start ? all.findIndex((p) => p.t >= start) : 0
  const before = all[from - 1] ?? all[from]
  return {
    points: all,
    start: from,
    base: before?.value ?? null,
    baseLocal: before?.local ?? null,
    inEur: true,
  }
}

/** Every daily bar in the stock's currency, today's price closing the last one. */
function dailyBars(history: HistoryPoint[], live: LiveQuote | null): Bar[] {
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
  return clean(all)
}

/** Fetched points as a line, in EUR when the server could convert them. */
const toPoints = (chart: Chart): Point[] =>
  chart.points
    .map((p) => ({ t: p.time, value: chart.in_eur ? p.close : p.close_local, local: p.close_local }))
    .filter((p): p is Point => p.value !== null && p.value > 0)

type Props = {
  theme: Theme
  printTarget?: HTMLDivElement | null
  symbol: string
  currency: string | null
  history: HistoryPoint[]
  live: LiveQuote | null
  /** The full-screen chart of this stock, with every tool (the comparator's chart). */
  advancedTo?: string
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

export function PriceChart({ symbol, currency, history, live, advancedTo, theme, printTarget }: Props) {
  const t = useT()
  const tag = intlTag()
  const dayTime = useMemo(() => dayTimeFormat(tag), [tag])
  // The settings page's default period (1 year otherwise).
  const [range, setRange] = useState<RangeId>(storedRange)
  // Counts the clicks on a period: the one shown comes back to its starting view.
  const [visit, setVisit] = useState(0)
  function pickRange(id: RangeId) {
    setRange(id)
    setVisit((n) => n + 1)
  }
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
  // Bars before the period, once the visitor scrolls back or zooms out to its start.
  const [wanted, setWanted] = useState<string | null>(null)
  const older = olderRange(step, remote, view === 'line' && (chart.data?.in_eur ?? false))
  const olderKey = older && `${symbol}:${older}`
  const past = useApi(olderKey && wanted === olderKey ? olderKey : null, () => api.chart(symbol, older!))
  const pastChart = past.data ?? null
  const more = olderKey !== null && !pastChart && !past.error

  const series = useMemo<Series | null>(() => {
    if (!remote) return dailySeries(history, live, range)
    const c = chart.data
    // keepPrevious may still hold another stock's or range's chart: wait for the right one.
    if (!c || c.range !== remote || c.symbol !== symbol) return null
    const shown = toPoints(c)
    const base = range === '1D' ? c.previous_close : (shown[0]?.value ?? null)
    const before =
      pastChart && pastChart.in_eur === c.in_eur ? toPoints(pastChart).filter((p) => p.t < (shown[0]?.t ?? '')) : []
    return { points: [...before, ...shown], start: before.length, base, inEur: c.in_eur }
  }, [remote, history, live, range, chart.data, pastChart, symbol])

  const stamp = remote === null ? dateTime : intradayBars ? localTime : weekTime
  const candles = useMemo<{ bars: Bar[]; start: number } | null>(() => {
    if (view !== 'candles') return null
    if (!remote) {
      const bars = dailyBars(history, live)
      const from = bars.length ? rangeStart(range, history[history.length - 1].date) : null
      return { bars, start: from ? Math.max(0, bars.findIndex((b) => b.time >= dateTime(from))) : 0 }
    }
    const c = chart.data
    if (!c || c.range !== remote || c.symbol !== symbol) return null
    const shown = chartBars(c, stamp)
    const bars = pastChart ? withOlder(chartBars(pastChart, stamp), shown) : shown
    return { bars, start: bars.length - shown.length }
  }, [view, remote, stamp, history, live, range, chart.data, pastChart, symbol])
  const bars = candles?.bars ?? null
  const firstBar = candles?.bars[candles.start]

  const points = useMemo(() => series?.points ?? [], [series])
  const line = useMemo(() => {
    // Euros are drawn in the currency chosen in pro mode, so that its axis has round marks.
    const { rate } = series?.inEur ? displayCurrency() : { rate: 1 }
    const kept: Point[] = []
    const times: number[] = []
    for (const p of points) {
      const time = stamp(p.t)
      // The hour the clocks go back would come twice.
      if (times.length && time <= times[times.length - 1]) continue
      times.push(time)
      kept.push(p)
    }
    return { kept, times, values: kept.map((p) => p.value * rate), rate, start: series ? Math.max(0, kept.indexOf(points[series.start])) : 0 }
  }, [points, series, stamp])
  const last = points[points.length - 1]
  // Candlesticks are in the stock's currency: their change too, from the same reference close.
  const candleBase = useMemo(() => {
    if (!firstBar) return null
    if (range === '1D') return chart.data?.previous_close_local ?? firstBar.open
    if (remote) return firstBar.open
    const i = history.findIndex((p) => dateTime(p.date) >= firstBar.time)
    return i > 0 ? history[i - 1].close_local : firstBar.open
  }, [firstBar, range, remote, chart.data, history])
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
  // These two themes keep the line neutral. Signed returns and candles still carry direction.
  const color = theme === 'estampe' || theme === 'night'
    ? 'var(--accent)'
    : change == null || change >= 0 ? 'var(--up)' : 'var(--down)'
  const money = (v: number) => (series?.inEur ? formatEur(v) : formatLocal(v, currency))
  const intraday = intradayBars
  const viewKey = `${symbol}|${range}|${step}|${visit}`
  // Prices that grew tenfold over the period (years of a coin) open on a logarithmic axis.
  const [logChoice, setLog] = useState<boolean | null>(null)
  const steep = useMemo(
    () =>
      readsBetterInLog(
        candles ? candles.bars.slice(candles.start).map((b) => b.close) : points.slice(series?.start ?? 0).map((p) => p.value),
      ),
    [candles, points, series],
  )
  const log = logChoice ?? steep
  const levels = useMemo<Level[]>(
    // Kept on screen even when the day trades entirely above or below.
    () =>
      range === '1D' && series?.base != null
        ? [{ value: series.base * line.rate, label: t.priceChart.previousClose, dashed: true, pinned: true }]
        : [],
    [range, series, line.rate, t],
  )
  const curves = useMemo(
    () => [{ id: 'price', values: line.values, color, width: 2 as const, area: true, showLast: theme === 'estampe' || theme === 'night' }],
    [line, color, theme],
  )

  function tooltipLabel(time: string) {
    if (intraday) return dayTime.format(new Date(time))
    if (step === '1wk') return t.priceChart.weekOf(formatDate(time))
    return formatDate(time)
  }

  return (
    <section className="panel price-chart">
      {printTarget && createPortal(<Estampe values={line.values} start={line.start} />, printTarget)}
      <div className="price-chart-head">
        <div>
          <h2>
            {view === 'candles' || (series && !series.inEur) ? t.priceChart.inQuoteCurrency(currency ?? t.stock.localCurrency) : t.priceChart.inDisplayCurrency(displayCurrency().currency)}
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
        <div className="price-chart-views">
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
          {advancedTo && (
            <Link className="chart-advanced-link" to={advancedTo} title={t.stock.advancedChartHint}>
              <span aria-hidden="true">⤢</span>
              <span className="chart-advanced-label">{t.stock.advancedChart}</span>
            </Link>
          )}
        </div>
        <div className="segmented range-picker" role="group" aria-label={t.priceChart.label}>
          {RANGES.map((id) => (
            <button
              key={id}
              type="button"
              title={t.ranges.title[id]}
              aria-pressed={id === range}
              onClick={() => pickRange(id)}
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
      {(view === 'candles' ? bars && bars.length < 2 : series && line.kept.length < 2) && (
        <p className="muted">{t.priceChart.notEnough}</p>
      )}
      {view === 'candles' && candles && candles.bars.length >= 2 && (
        <CandleChart
          bars={candles.bars}
          start={candles.start}
          viewKey={viewKey}
          more={more}
          onMore={() => setWanted(olderKey)}
          log={log}
          onLog={setLog}
          currency={currency}
          intraday={intraday}
          weekly={step === '1wk'}
          indicators={pro ? indicators : []}
        />
      )}
      {view === 'line' && series && line.kept.length >= 2 && (
        <CurveChart
          className="price-chart-plot"
          times={line.times}
          curves={curves}
          levels={levels}
          start={line.start}
          viewKey={viewKey}
          intraday={intraday}
          marks={(v) => moneyMarks(v, series.inEur ? displayCurrency().currency : currency)}
          log={log}
          onLog={setLog}
          more={more}
          onMore={() => setWanted(olderKey)}
          onReset={() => setWanted(null)}
          tooltip={(i) => {
            const p = line.kept[i]
            return (
              <div className="chart-tooltip">
                <div className="muted">{tooltipLabel(p.t)}</div>
                <strong>{money(p.value)}</strong>
                {series.inEur && currency && currency !== displayCurrency().currency && (
                  <div className="muted">{formatLocal(p.local, currency)}</div>
                )}
              </div>
            )
          }}
        />
      )}
      {intraday && series && view === 'line' && (
        <p className="muted small">{t.priceChart.note}</p>
      )}
    </section>
  )
}
