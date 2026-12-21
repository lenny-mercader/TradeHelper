import { api, type ChartRange } from '../api'

/** Chart periods, the same on a stock's page and in the comparator. */
export type Timeframe = '1D' | '5D' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | '5Y' | 'MAX'

/** Labels and tooltips: t.ranges.short and t.ranges.title. */
export const TIMEFRAMES: Timeframe[] = ['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'MAX']

/** Length of one bar (candle, or point of the line). */
export type Step = '1m' | '5m' | '15m' | '60m' | '1d' | '1wk' | '1mo'
type StepOption = { step: Step; remote: ChartRange | null } // null: the stored daily history

const long = (r: Timeframe): StepOption[] => [
  { step: '60m', remote: `${r}_60m` },
  { step: '1d', remote: null },
  { step: '1wk', remote: `${r}_1wk` },
]
/** The bar lengths offered on each period (the chart API's ranges, see services/chart). */
export const STEPS: Record<Timeframe, StepOption[]> = {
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
/** The bar length a period starts on (on a stock's page). */
export const DEFAULT_STEP: Record<Timeframe, Step> = {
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
/** The comparator's charts start on hourly bars over a month. */
export const TRADING_DEFAULT_STEP: Record<Timeframe, Step> = { ...DEFAULT_STEP, '1M': '60m' }

export const INTRADAY_STEPS: Step[] = ['1m', '5m', '15m', '60m']
export const isIntradayStep = (step: Step) => INTRADAY_STEPS.includes(step)

/** The chosen bar length if the period offers it, the period's default otherwise. */
export const stepFor = (tf: Timeframe, step: Step | undefined): Step =>
  step && STEPS[tf].some((o) => o.step === step) ? step : TRADING_DEFAULT_STEP[tf]

/**
 * One bar in the stock's own currency. `time` is in seconds, already shifted for display:
 * intraday bars to the viewer's time zone (the chart library shows UTC), daily and weekly bars
 * to midnight UTC of their date.
 */
export type Bar = {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export type BarSet = { symbol: string; timeframe: Timeframe; step: Step; currency: string | null; bars: Bar[] }

const DAY = 86_400

/** Midnight UTC of the bar's calendar date, in seconds. */
export function dateTime(isoDate: string) {
  return Date.UTC(+isoDate.slice(0, 4), +isoDate.slice(5, 7) - 1, +isoDate.slice(8, 10)) / 1000
}

/** An absolute instant shown in the viewer's time zone (seconds). */
export function localTime(iso: string) {
  const ms = new Date(iso).getTime()
  return Math.round(ms / 1000) - new Date(ms).getTimezoneOffset() * 60
}

/** Weekly bars are stamped at midnight in the exchange's zone: take the date around noon UTC. */
export function weekTime(iso: string) {
  const noon = new Date(new Date(iso).getTime() + 12 * 3600 * 1000)
  return Date.UTC(noon.getUTCFullYear(), noon.getUTCMonth(), noon.getUTCDate()) / 1000
}

function dailyStart(tf: Timeframe, lastTime: number): number {
  const d = new Date(lastTime * 1000)
  if (tf === '1M') d.setUTCMonth(d.getUTCMonth() - 1)
  else if (tf === '3M') d.setUTCMonth(d.getUTCMonth() - 3)
  else if (tf === '6M') d.setUTCMonth(d.getUTCMonth() - 6)
  else if (tf === 'YTD') return Date.UTC(d.getUTCFullYear(), 0, 1) / 1000
  else if (tf === '1Y') d.setUTCFullYear(d.getUTCFullYear() - 1)
  else return 0 // 5Y: the whole stored history
  return d.getTime() / 1000
}

/** Loads the bars of one stock, period and bar length (the stock is opened server-side first). */
export async function loadBars(symbol: string, tf: Timeframe, step: Step = TRADING_DEFAULT_STEP[tf]): Promise<BarSet> {
  const quote = await api.instrument(symbol)
  const remote = STEPS[tf].find((o) => o.step === step)?.remote ?? null
  if (remote) {
    const chart = await api.chart(symbol, remote)
    const stamp = isIntradayStep(step) ? localTime : weekTime
    return {
      symbol: quote.symbol,
      timeframe: tf,
      step,
      currency: chart.currency,
      bars: dedupe(
        chart.points.map((p) => ({
          time: stamp(p.time),
          open: p.open_local,
          high: p.high_local,
          low: p.low_local,
          close: p.close_local,
          volume: p.volume,
        })),
      ),
    }
  }
  const history = await api.history(symbol)
  const bars = history.map((p) => ({
    time: dateTime(p.date),
    open: p.open_local,
    high: p.high_local,
    low: p.low_local,
    close: p.close_local,
    volume: p.volume,
  }))
  const start = bars.length ? dailyStart(tf, bars[bars.length - 1].time) : 0
  return {
    symbol: quote.symbol,
    timeframe: tf,
    step,
    currency: quote.currency,
    bars: bars.filter((b) => b.time >= start),
  }
}

/** The chart library needs strictly increasing times (DST shifts can produce duplicates). */
export function dedupe(bars: Bar[]): Bar[] {
  const out: Bar[] = []
  for (const b of bars) {
    if (out.length && b.time <= out[out.length - 1].time) continue
    out.push(b)
  }
  return out
}

/** Typical spacing between bars, to place points beyond the last bar (drawings, previews). */
export function barSpacing(bars: Bar[]): number {
  if (bars.length < 2) return DAY
  const gaps = bars.slice(1).map((b, i) => b.time - bars[i].time)
  gaps.sort((a, b) => a - b)
  return gaps[Math.floor(gaps.length / 2)]
}
