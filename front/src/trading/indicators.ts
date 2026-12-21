/**
 * Technical indicators on closing prices, in the usual textbook definitions (the ones trading
 * platforms use). Each returns one value per input bar, `null` until enough bars exist.
 */

export type Series = (number | null)[]

/** Simple moving average over `period` bars. */
export function sma(values: number[], period: number): Series {
  const out: Series = []
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    sum += values[i]
    if (i >= period) sum -= values[i - period]
    out.push(i >= period - 1 ? sum / period : null)
  }
  return out
}

/** Exponential moving average, seeded with the SMA of the first `period` bars. */
export function ema(values: number[], period: number): Series {
  const out: Series = []
  const k = 2 / (period + 1)
  let prev: number | null = null
  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) {
      out.push(null)
      continue
    }
    if (prev === null) {
      let seed = 0
      for (let j = i - period + 1; j <= i; j++) seed += values[j]
      prev = seed / period
    } else {
      prev = values[i] * k + prev * (1 - k)
    }
    out.push(prev)
  }
  return out
}

export type Bands = { middle: Series; upper: Series; lower: Series }

/** Bollinger bands: SMA ± `mult` population standard deviations over `period` bars. */
export function bollinger(values: number[], period = 20, mult = 2): Bands {
  const middle = sma(values, period)
  const upper: Series = []
  const lower: Series = []
  for (let i = 0; i < values.length; i++) {
    const m = middle[i]
    if (m === null) {
      upper.push(null)
      lower.push(null)
      continue
    }
    let variance = 0
    for (let j = i - period + 1; j <= i; j++) variance += (values[j] - m) ** 2
    const sd = Math.sqrt(variance / period)
    upper.push(m + mult * sd)
    lower.push(m - mult * sd)
  }
  return { middle, upper, lower }
}

/** Relative Strength Index with Wilder's smoothing (0 to 100). */
export function rsi(values: number[], period = 14): Series {
  const out: Series = values.map(() => null)
  if (values.length <= period) return out
  let gain = 0
  let loss = 0
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1]
    if (change >= 0) gain += change
    else loss -= change
  }
  gain /= period
  loss /= period
  const value = () => (loss === 0 ? 100 : 100 - 100 / (1 + gain / loss))
  out[period] = value()
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1]
    gain = (gain * (period - 1) + Math.max(change, 0)) / period
    loss = (loss * (period - 1) + Math.max(-change, 0)) / period
    out[i] = value()
  }
  return out
}

export type Macd = { macd: Series; signal: Series; histogram: Series }

/** MACD: EMA(fast) - EMA(slow), its EMA(signal), and their difference. */
export function macd(values: number[], fast = 12, slow = 26, signalPeriod = 9): Macd {
  const fastEma = ema(values, fast)
  const slowEma = ema(values, slow)
  const line: Series = values.map((_, i) =>
    fastEma[i] !== null && slowEma[i] !== null ? (fastEma[i] as number) - (slowEma[i] as number) : null,
  )
  // The signal line is an EMA of the MACD line, starting where the MACD line starts.
  const start = line.findIndex((v) => v !== null)
  const signal: Series = values.map(() => null)
  if (start >= 0) {
    const tail = ema(line.slice(start) as number[], signalPeriod)
    tail.forEach((v, j) => {
      signal[start + j] = v
    })
  }
  const histogram: Series = line.map((v, i) =>
    v !== null && signal[i] !== null ? v - (signal[i] as number) : null,
  )
  return { macd: line, signal, histogram }
}

/** Average true range (Wilder): the typical daily move, in price, gaps included. */
export function atr(bars: { high: number; low: number; close: number }[], period = 14): Series {
  const out: Series = bars.map(() => null)
  let avg = 0
  for (let i = 1; i < bars.length; i++) {
    const { high, low } = bars[i]
    const prev = bars[i - 1].close
    const range = Math.max(high - low, Math.abs(high - prev), Math.abs(low - prev))
    if (i < period) avg += range / period
    else if (i === period) {
      avg += range / period
      out[i] = avg
    } else {
      avg = (avg * (period - 1) + range) / period
      out[i] = avg
    }
  }
  return out
}

/** Volume-weighted average price, on the typical price (high + low + close) / 3. `resetDaily`:
 * starts again each day (intraday bars, `time` in seconds); otherwise runs from the first bar. */
export function vwap(
  bars: { time: number; high: number; low: number; close: number; volume: number }[],
  resetDaily: boolean,
): Series {
  let day = -1
  let pv = 0
  let vol = 0
  return bars.map((b) => {
    const d = Math.floor(b.time / 86400)
    if (resetDaily && d !== day) {
      day = d
      pv = 0
      vol = 0
    }
    pv += ((b.high + b.low + b.close) / 3) * b.volume
    vol += b.volume
    return vol > 0 ? pv / vol : null
  })
}

/** The stock page's indicators (pro mode, candlesticks). */
export type IndicatorId = 'sma20' | 'sma50' | 'bollinger' | 'rsi'
export const INDICATORS: IndicatorId[] = ['sma20', 'sma50', 'bollinger', 'rsi']

/**
 * Heikin Ashi candles: each one averages the bar with the previous candle, which smooths the
 * noise so trends read as runs of one colour. Time and volume are kept.
 */
export function heikinAshi<B extends { open: number; high: number; low: number; close: number }>(bars: B[]): B[] {
  const out: B[] = []
  for (const b of bars) {
    const close = (b.open + b.high + b.low + b.close) / 4
    const prev = out[out.length - 1]
    const open = prev ? (prev.open + prev.close) / 2 : (b.open + b.close) / 2
    out.push({ ...b, open, close, high: Math.max(b.high, open, close), low: Math.min(b.low, open, close) })
  }
  return out
}
