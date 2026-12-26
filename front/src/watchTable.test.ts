import { describe, expect, it } from 'vitest'
import type { Quote, WatchFigures } from './api'
import { columnState, countFilters, matches, nextSort, readFilters, rowOf, sortRows, writeFilters } from './watchTable'

const quote = (symbol: string, over: Partial<Quote> = {}): Quote => ({
  symbol, name: `${symbol} Inc.`, exchange: null, currency: 'USD', date: '2026-12-21', close: 100, close_local: 110,
  change_percent: 1, volume: 200_000, followed: true, favorite: false, ...over,
})
const figures = (over: Partial<WatchFigures> = {}) =>
  ({ symbol: 'A', close: 100, close_local: 110, high_52w: 120, low_52w: 70, perf_1y: 50, pe: 20, dividend_yield: 2,
    market_cap: 5e9, average_volume: 100_000, country: 'France', sector: 'Technology', ...over }) as WatchFigures
const none = readFilters(new URLSearchParams())

describe('rowOf', () => {
  it('brings the figures to the price shown', () => {
    // 10 % above the stored close.
    const { values } = rowOf(quote('A', { close: 110, close_local: 121 }), figures())
    expect(values.perf_1y).toBeCloseTo(65)
    expect(values.pe).toBeCloseTo(22)
    expect(values.dividend).toBeCloseTo(2 / 1.1)
    expect(values.cap).toBeCloseTo(5.5e9)
    expect(values.rel_volume).toBe(2)
    // A new high: the range stretches to it.
    expect(values.from_high).toBe(0)
    expect(values.range).toBe(100)
  })

  it('has empty cells, not zeros, without figures', () => {
    const { values } = rowOf(quote('A'), undefined)
    expect(values.price).toBe(100)
    for (const id of ['perf_1y', 'pe', 'cap', 'rel_volume', 'range', 'target', 'margin'] as const) expect(values[id]).toBeNull()
  })
})

describe('filters', () => {
  const row = rowOf(quote('A'), figures())
  it('go through the address and back', () => {
    const f = { ...none, q: 'a', favorites: true, countries: ['France', 'Japan'], nearHigh: '5', min: { pe: '10' }, max: { pe: '30' } }
    expect(readFilters(writeFilters(f))).toEqual(f)
    expect(countFilters(f)).toBe(5)
    expect(countFilters(none)).toBe(0)
  })

  it('keep what is within the bounds', () => {
    expect(matches(row, none)).toBe(true)
    expect(matches(row, { ...none, min: { cap: '4' }, max: { cap: '6' } })).toBe(true)
    expect(matches(row, { ...none, min: { cap: '6' } })).toBe(false)
    expect(matches(row, { ...none, nearHigh: '10' })).toBe(true) // 8.3 % below
    expect(matches(row, { ...none, nearHigh: '5' })).toBe(false)
    expect(matches(row, { ...none, countries: ['Japan'] })).toBe(false)
    expect(matches(row, { ...none, q: ' a inc' })).toBe(true)
    expect(matches(row, { ...none, favorites: true })).toBe(false)
  })

  it('leave out a stock without the figure, but not for a half-typed bound', () => {
    const empty = rowOf(quote('B'), undefined)
    expect(matches(empty, { ...none, max: { pe: '30' } })).toBe(false)
    expect(matches(empty, { ...none, max: { pe: '-' } })).toBe(true)
  })
})

describe('sorting', () => {
  const rows = [
    rowOf(quote('B'), figures({ pe: 10 })),
    rowOf(quote('C'), undefined),
    rowOf(quote('A'), figures({ pe: 30 })),
  ]
  const order = (by: 'pe' | 'name', dir: 'asc' | 'desc') =>
    sortRows(rows, { by, order: dir }, (r) => r.quote.symbol).map((r) => r.quote.symbol).join('')

  it('puts missing figures last both ways', () => {
    expect(order('pe', 'desc')).toBe('ABC')
    expect(order('pe', 'asc')).toBe('BAC')
    expect(order('name', 'desc')).toBe('CBA')
  })

  it('starts from the largest figure, or the first word, then turns round', () => {
    expect(nextSort({ by: 'name', order: 'asc' }, 'pe')).toEqual({ by: 'pe', order: 'desc' })
    expect(nextSort({ by: 'pe', order: 'desc' }, 'pe')).toEqual({ by: 'pe', order: 'asc' })
    expect(nextSort({ by: 'pe', order: 'desc' }, 'sector').order).toBe('asc')
  })
})

it('columns keep the user’s choice over the default', () => {
  expect(columnState({}, 'pe')).toBe('shown')
  expect(columnState({}, 'roe')).toBe('hidden')
  expect(columnState({ pe: 'reduced', roe: 'shown' }, 'pe')).toBe('reduced')
  expect(columnState({ pe: 'reduced', roe: 'shown' }, 'roe')).toBe('shown')
})
