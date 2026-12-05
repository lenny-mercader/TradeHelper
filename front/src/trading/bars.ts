import { api } from '../api'

/** Chart time frames of the trading view: the range shown and the duration of each bar. */
export type Timeframe = '1D' | '5D' | '1M' | '6M' | '1Y' | '5Y' | 'MAX'

export const TIMEFRAMES: { id: Timeframe; label: string; title: string }[] = [
  { id: '1D', label: '1J', title: 'Aujourd’hui, bougies de 5 minutes' },
  { id: '5D', label: '5J', title: '5 séances, bougies de 15 minutes' },
  { id: '1M', label: '1M', title: '1 mois, bougies d’1 heure' },
  { id: '6M', label: '6M', title: '6 mois, bougies journalières' },
  { id: '1Y', label: '1A', title: '1 an, bougies journalières' },
  { id: '5Y', label: '5A', title: '5 ans, bougies journalières' },
  { id: 'MAX', label: 'Max', title: 'Depuis l’introduction, bougies hebdomadaires' },
]

export const isIntraday = (tf: Timeframe) => tf === '1D' || tf === '5D' || tf === '1M'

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

export type BarSet = { symbol: string; timeframe: Timeframe; currency: string | null; bars: Bar[] }

const DAY = 86_400

/** Midnight UTC of the bar's calendar date, in seconds. */
function dateTime(isoDate: string) {
  return Date.UTC(+isoDate.slice(0, 4), +isoDate.slice(5, 7) - 1, +isoDate.slice(8, 10)) / 1000
}

/** An absolute instant shown in the viewer's time zone (seconds). */
function localTime(iso: string) {
  const ms = new Date(iso).getTime()
  return Math.round(ms / 1000) - new Date(ms).getTimezoneOffset() * 60
}

/** Weekly bars are stamped at midnight in the exchange's zone: take the date around noon UTC. */
function weekTime(iso: string) {
  const noon = new Date(new Date(iso).getTime() + 12 * 3600 * 1000)
  return Date.UTC(noon.getUTCFullYear(), noon.getUTCMonth(), noon.getUTCDate()) / 1000
}

function dailyStart(tf: Timeframe, lastTime: number): number {
  const d = new Date(lastTime * 1000)
  if (tf === '6M') d.setUTCMonth(d.getUTCMonth() - 6)
  else if (tf === '1Y') d.setUTCFullYear(d.getUTCFullYear() - 1)
  else return 0 // 5Y: the whole stored history
  return d.getTime() / 1000
}

/** Loads the bars of one stock and time frame (the stock is opened server-side first). */
export async function loadBars(symbol: string, tf: Timeframe): Promise<BarSet> {
  const quote = await api.instrument(symbol)
  if (tf === '1D' || tf === '5D' || tf === '1M' || tf === 'MAX') {
    const chart = await api.chart(symbol, tf)
    const stamp = tf === 'MAX' ? weekTime : localTime
    return {
      symbol: quote.symbol,
      timeframe: tf,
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
    currency: quote.currency,
    bars: bars.filter((b) => b.time >= start),
  }
}

/** The chart library needs strictly increasing times (DST shifts can produce duplicates). */
function dedupe(bars: Bar[]): Bar[] {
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
