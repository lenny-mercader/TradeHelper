import { describe, expect, it } from 'vitest'
import type { CompareRow, WatchFigures } from './api'
import { best, filledSheet, SHEET, sheetRow, yearPosition } from './compareSheet'

const row: CompareRow = {
  symbol: 'AAA', name: 'Alpha', currency: 'USD', close: 90, perf_1m: 1, perf_1y: 20, perf_5y: null,
  volatility_1y: 25, high_52w: 100, low_52w: 60, error: null,
}

describe('the comparison', () => {
  it('names a best only among several known values', () => {
    expect(best([1, -2, null])).toBe(1)
    expect(best([null, 4])).toBeNull()
    expect(best([])).toBeNull()
  })

  it('places the close in its year', () => {
    expect(yearPosition(row)).toBe(75)
    expect(yearPosition({ ...row, close: 120 })).toBe(100)
    expect(yearPosition({ ...row, high_52w: 60 })).toBeNull()
    expect(yearPosition({ ...row, close: null })).toBeNull()
  })

  it('keeps its own figures when the detailed ones are missing', () => {
    const { values } = sheetRow(row, undefined)
    expect(values).toMatchObject({ price: 90, range: 75, perf_1y: 20, volatility: 25, pe: null, local: null })
    expect(values.from_high).toBeCloseTo(-10)
    expect(values.from_low).toBeCloseTo(50)
  })

  it('adds the detailed figures at the same close', () => {
    const f = { symbol: 'AAA', close: 90, close_local: 100, pe: 30, perf_6m: 7, target_price: 120, profit_margin: 0.2 } as WatchFigures
    const { values } = sheetRow(row, f)
    expect(values).toMatchObject({ local: 100, pe: 30, margin: 20 })
    expect(values.target).toBeCloseTo(20)
    expect(values.perf_6m).toBeCloseTo(7)
  })

  it('shows each figure once', () => {
    const lines = SHEET.flatMap((g) => g.lines)
    expect(new Set(lines).size).toBe(lines.length)
  })

  it('leaves out the lines and blocks no stock has a value for', () => {
    const f = { symbol: 'AAA', close: 90, close_local: 100, pe: 30 } as WatchFigures
    const withPe = filledSheet([{ r: row, row: sheetRow(row, f) }, { r: row, row: sheetRow(row, undefined) }])
    expect(withPe.find((g) => g.group === 'valuation')?.lines).toEqual(['pe'])
    const without = filledSheet([{ r: row, row: sheetRow(row, undefined) }])
    expect(without.map((g) => g.group)).toEqual(['performance', 'company', 'risk'])
    expect(without[0].lines).toEqual(['perf_1m', 'perf_1y'])
  })
})
