import { describe, expect, it } from 'vitest'
import { type Bar, clean, extend, olderRange } from './bars'
import { markDecimals, priceDecimals, readsBetterInLog } from './scale'

describe('price axis', () => {
  it('gives small prices the decimals they need', () => {
    expect([49431.88, 345.67, 12, 3.2, 0.31, 0.0503, 0.00000318].map(priceDecimals)).toEqual([2, 2, 2, 3, 4, 5, 9])
    expect(priceDecimals(0)).toBe(2)
  })

  it('writes marks exactly, without needless decimals', () => {
    expect(markDecimals([20000, 40000, 60000])).toBe(0)
    expect(markDecimals([345, 347.5, 350])).toBe(1)
    expect(markDecimals([0.000002, 0.000004, 0.000006])).toBe(6)
    expect(markDecimals([0.1, 0.2, 0.30000000000000004])).toBe(1)
    expect(markDecimals([0.001, 0.01, 0.1])).toBe(3) // logarithmic
    expect(markDecimals([5])).toBe(3)
  })

  it('is logarithmic from a tenfold rise', () => {
    expect(readsBetterInLog([210, 123513])).toBe(true)
    expect(readsBetterInLog([15787, 124752])).toBe(false)
    expect(readsBetterInLog([0, 5, 6])).toBe(false) // a zero is a missing price
    expect(readsBetterInLog([])).toBe(false)
  })
})

const bar = (time: number, close: number, more: Partial<Bar> = {}): Bar => ({
  time, open: close, high: close, low: close, close, volume: 1, ...more,
}) // prettier-ignore

describe('bars', () => {
  it('drops the zeros of coins worth next to nothing', () => {
    expect(clean([bar(1, 0), bar(2, 4, { low: 0, open: 0 })])).toEqual([bar(2, 4)])
    expect(clean([bar(3, 4, { open: 5, high: 6, low: 3 })])).toEqual([bar(3, 4, { open: 5, high: 6, low: 3 })])
  })

  it('knows what to load to go further back', () => {
    expect(olderRange('5m', '1D')).toBe('5D_5m')
    expect(olderRange('60m', '1M')).toBe('1Y_60m')
    expect(olderRange('60m', '1Y_60m')).toBeNull()
    expect(olderRange('1d', null)).toBeNull() // the whole daily history is there
    expect(olderRange('1wk', '3M_1wk')).toBe('MAX')
    expect(olderRange('1wk', '3M_1wk', true)).toBe('1Y_1wk')
  })

  it('puts older bars before the period and remembers where it starts', () => {
    const set = { symbol: 'X', timeframe: '1D', step: '5m', currency: 'EUR', bars: [bar(3, 1), bar(4, 1)], start: 0, range: '1D' } as const
    const wider = extend({ ...set, bars: [...set.bars] }, [bar(1, 2), bar(2, 2), bar(3, 9)])
    expect(wider.bars.map((b) => b.close)).toEqual([2, 2, 1, 1])
    expect(wider.start).toBe(2)
  })
})
