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

type Hlc = { high: number; low: number; close: number }

/** Highest high and lowest low over the last `period` bars (null before enough bars). */
function channel(bars: Hlc[], i: number, period: number): { high: number; low: number } | null {
  if (i < period - 1) return null
  let high = -Infinity
  let low = Infinity
  for (let j = i - period + 1; j <= i; j++) {
    high = Math.max(high, bars[j].high)
    low = Math.min(low, bars[j].low)
  }
  return { high, low }
}

/** Simple moving average of a series with gaps (null until `period` values in a row). */
function smaOf(values: Series, period: number): Series {
  return values.map((_, i) => {
    if (i < period - 1) return null
    let sum = 0
    for (let j = i - period + 1; j <= i; j++) {
      const v = values[j]
      if (v === null) return null
      sum += v
    }
    return sum / period
  })
}

export type Stochastic = { k: Series; d: Series }

/** Slow stochastic: where the close sits in the range of the last `period` bars (0-100), smoothed, and its average %D. */
export function stochastic(bars: Hlc[], period = 14, smooth = 3, dPeriod = 3): Stochastic {
  const raw: Series = bars.map((b, i) => {
    const c = channel(bars, i, period)
    if (!c) return null
    return c.high === c.low ? 50 : ((b.close - c.low) / (c.high - c.low)) * 100
  })
  const k = smaOf(raw, smooth)
  return { k, d: smaOf(k, dPeriod) }
}

/** On-balance volume: the volume added on up closes and taken away on down closes. */
export function obv(bars: { close: number; volume: number }[]): Series {
  let total = 0
  return bars.map((b, i) => {
    if (i > 0) total += b.close > bars[i - 1].close ? b.volume : b.close < bars[i - 1].close ? -b.volume : 0
    return total
  })
}

export type Ichimoku = {
  tenkan: Series
  kijun: Series
  /** Leading spans, already shifted `kijun` bars forward: index i is plotted at bar i (beyond the last bar too). */
  spanA: Series
  spanB: Series
  /** The close shifted `kijun` bars back. */
  chikou: Series
  /** How many bars the leading spans go past the last bar. */
  shift: number
}

/** Ichimoku cloud (conversion line, base line, leading spans A and B, lagging span). */
export function ichimoku(bars: Hlc[], tenkanPeriod = 9, kijunPeriod = 26, senkouPeriod = 52): Ichimoku {
  const mid = (period: number): Series =>
    bars.map((_, i) => {
      const c = channel(bars, i, period)
      return c ? (c.high + c.low) / 2 : null
    })
  const tenkan = mid(tenkanPeriod)
  const kijun = mid(kijunPeriod)
  const spanBRaw = mid(senkouPeriod)
  const shift = kijunPeriod
  const n = bars.length + shift
  const spanA: Series = Array.from({ length: n }, (_, i) => {
    const j = i - shift
    return j >= 0 && tenkan[j] !== null && kijun[j] !== null ? ((tenkan[j] as number) + (kijun[j] as number)) / 2 : null
  })
  const spanB: Series = Array.from({ length: n }, (_, i) => (i - shift >= 0 ? spanBRaw[i - shift] : null))
  const chikou: Series = bars.map((_, i) => (i + shift < bars.length ? bars[i + shift].close : null))
  return { tenkan, kijun, spanA, spanB, chikou, shift }
}

export type Supertrend = { value: Series; up: (boolean | null)[] }

/** Supertrend: a trailing stop `mult` ATRs from the middle of the bar, below the price in an uptrend and above it in a downtrend. */
export function supertrend(bars: Hlc[], period = 10, mult = 3): Supertrend {
  const range = atr(bars, period)
  const value: Series = bars.map(() => null)
  const up: (boolean | null)[] = bars.map(() => null)
  let upper = 0
  let lower = 0
  let trendUp = true
  let started = false
  bars.forEach((b, i) => {
    const a = range[i]
    if (a === null) return
    const mid = (b.high + b.low) / 2
    const basicUpper = mid + mult * a
    const basicLower = mid - mult * a
    const prevClose = bars[i - 1]?.close ?? b.close
    if (!started) {
      upper = basicUpper
      lower = basicLower
      trendUp = b.close >= mid
      started = true
    } else {
      // The bands only tighten while the price stays on their side.
      upper = basicUpper < upper || prevClose > upper ? basicUpper : upper
      lower = basicLower > lower || prevClose < lower ? basicLower : lower
      if (trendUp && b.close < lower) trendUp = false
      else if (!trendUp && b.close > upper) trendUp = true
    }
    value[i] = trendUp ? lower : upper
    up[i] = trendUp
  })
  return { value, up }
}

export type Pivots = { p: Series; r1: Series; s1: Series; r2: Series; s2: Series }

/**
 * Classic floor pivots: each period (a day, a month or a year, given by `periodOf`) gets the levels
 * computed from the previous period's high, low and close. Null over the first period.
 */
export function pivots(bars: (Hlc & { time: number })[], periodOf: (time: number) => number): Pivots {
  const out: Pivots = { p: [], r1: [], s1: [], r2: [], s2: [] }
  let current: number | null = null
  let acc: Hlc | null = null
  let levels: [number, number, number, number, number] | null = null
  for (const b of bars) {
    const period = periodOf(b.time)
    if (period !== current) {
      if (acc) {
        const p = (acc.high + acc.low + acc.close) / 3
        levels = [p, 2 * p - acc.low, 2 * p - acc.high, p + (acc.high - acc.low), p - (acc.high - acc.low)]
      }
      current = period
      acc = { high: b.high, low: b.low, close: b.close }
    } else if (acc) {
      acc = { high: Math.max(acc.high, b.high), low: Math.min(acc.low, b.low), close: b.close }
    }
    out.p.push(levels?.[0] ?? null)
    out.r1.push(levels?.[1] ?? null)
    out.s1.push(levels?.[2] ?? null)
    out.r2.push(levels?.[3] ?? null)
    out.s2.push(levels?.[4] ?? null)
  }
  return out
}
