import { describe, expect, it } from 'vitest'
import { atr, bollinger, ema, heikinAshi, macd, rsi, sma, vwap } from './indicators'

const close = (series: (number | null)[], digits = 4) =>
  series.map((v) => (v === null ? null : Number(v.toFixed(digits))))

describe('sma', () => {
  it('averages the last N values, null before', () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4])
  })
})

describe('ema', () => {
  it('starts from the SMA, then weights recent values by 2 / (N + 1)', () => {
    // k = 0.5 for N = 3: seed (1+2+3)/3 = 2, then 4*0.5+2*0.5 = 3, then 5*0.5+3*0.5 = 4
    expect(ema([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4])
    expect(close(ema([10, 10, 10, 20], 3))).toEqual([null, null, 10, 15])
  })
})

describe('bollinger', () => {
  it('is flat on a constant series', () => {
    const b = bollinger([5, 5, 5, 5], 2)
    expect(b.middle).toEqual([null, 5, 5, 5])
    expect(b.upper).toEqual([null, 5, 5, 5])
    expect(b.lower).toEqual([null, 5, 5, 5])
  })

  it('uses the population standard deviation', () => {
    // [2, 4]: mean 3, population sd 1 -> 3 ± 2
    const b = bollinger([2, 4], 2, 2)
    expect(b.upper[1]).toBe(5)
    expect(b.lower[1]).toBe(1)
  })
})

describe('rsi', () => {
  it('is 100 when prices only rise and 0 when they only fall', () => {
    expect(rsi([1, 2, 3, 4, 5, 6], 3).slice(3)).toEqual([100, 100, 100])
    expect(rsi([6, 5, 4, 3, 2, 1], 3).slice(3)).toEqual([0, 0, 0])
  })

  it('matches Wilder smoothing on a known sequence', () => {
    // Period 2 over [1, 2, 1, 2]: first avg gain .5, avg loss .5 -> 50;
    // then gain (.5*1 + 1)/2 = .75, loss (.5*1 + 0)/2 = .25 -> 75.
    expect(rsi([1, 2, 1, 2], 2)).toEqual([null, null, 50, 75])
  })

  it('needs more than `period` values', () => {
    expect(rsi([1, 2, 3], 3)).toEqual([null, null, null])
  })
})

describe('macd', () => {
  it('is zero everywhere on a constant series', () => {
    const m = macd(Array(40).fill(10), 3, 6, 2)
    expect(m.macd.slice(5)).toEqual(Array(35).fill(0))
    expect(m.signal.slice(6)).toEqual(Array(34).fill(0))
    expect(m.histogram.slice(6)).toEqual(Array(34).fill(0))
  })

  it('starts the signal line once the MACD line exists', () => {
    const values = Array.from({ length: 12 }, (_, i) => i + 1)
    const m = macd(values, 2, 4, 3)
    expect(m.macd.findIndex((v) => v !== null)).toBe(3) // slow EMA needs 4 bars
    expect(m.signal.findIndex((v) => v !== null)).toBe(5) // + 3 MACD values for the signal
    // A steady uptrend: the fast EMA sits above the slow one.
    expect((m.macd[11] as number) > 0).toBe(true)
  })
})

describe('atr', () => {
  it('averages the true range, gaps included', () => {
    const bars = [
      { high: 10, low: 9, close: 10 },
      { high: 11, low: 10, close: 11 }, // range 1
      { high: 14, low: 13, close: 13 }, // gap: |14 - 11| = 3
      { high: 13, low: 12, close: 12 }, // range 1
    ]
    expect(atr(bars, 2)).toEqual([null, null, 2, 1.5])
  })
})

describe('vwap', () => {
  const bar = (time: number, price: number, volume: number) => ({ time, high: price, low: price, close: price, volume })
  it('weights prices by volume', () => {
    expect(vwap([bar(0, 10, 1), bar(60, 20, 3)], true)).toEqual([10, 17.5])
  })
  it('starts again each day on intraday bars only', () => {
    const bars = [bar(0, 10, 1), bar(86400, 20, 1)]
    expect(vwap(bars, true)).toEqual([10, 20])
    expect(vwap(bars, false)).toEqual([10, 15])
  })
})

describe('heikinAshi', () => {
  it('averages each bar with the previous candle', () => {
    const ha = heikinAshi([
      { time: 1, open: 10, high: 14, low: 8, close: 12 },
      { time: 2, open: 12, high: 16, low: 11, close: 15 },
    ])
    expect(ha[0]).toEqual({ time: 1, open: 11, high: 14, low: 8, close: 11 })
    expect(ha[1].open).toBe(11) // (11 + 11) / 2
    expect(ha[1].close).toBe(13.5) // (12 + 16 + 11 + 15) / 4
    expect(ha[1].high).toBe(16)
    expect(ha[1].low).toBe(11)
  })
})
