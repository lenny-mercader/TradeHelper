import { describe, expect, it } from 'vitest'
import type { PortfolioHistory } from './api'
import { comparePortfolios } from './portfolioCompare'

const old: PortfolioHistory = {
  dates: ['2026-01-05', '2026-01-06', '2026-01-08'],
  values: [10_000, 11_000, 9_900],
  benchmark: [10_000, 10_100, 10_200],
}
// Another starting cash, another calendar (a coin: every day).
const young: PortfolioHistory = {
  dates: ['2026-01-06', '2026-01-07', '2026-01-08'],
  values: [500, 550, 600],
  benchmark: [500, null, 510],
}
const rounded = (values: (number | null)[]) => values.map((v) => v && Math.round(v * 100) / 100)

describe('comparePortfolios', () => {
  it('counts each portfolio from its own first day', () => {
    const { dates, curves, index } = comparePortfolios([young, old], false)
    expect(dates).toEqual(['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08'])
    expect(rounded(curves[0].values)).toEqual([null, 0, 10, 20])
    // No session on the 7th: the last value stays.
    expect(rounded(curves[1].values)).toEqual([0, 10, 10, -1])
    expect(curves[0].gain).toBe(100)
    expect(rounded([curves[0].index, curves[1].index])).toEqual([2, 2])
    expect(rounded(index)).toEqual([0, 1, 1, 2])
  })

  it('counts them all from the day the youngest started', () => {
    const { dates, curves, index } = comparePortfolios([young, old], true)
    expect(dates).toEqual(['2026-01-06', '2026-01-07', '2026-01-08'])
    expect(rounded(curves[1].values)).toEqual([0, 0, -10])
    expect(curves[1].gain).toBe(-1_100)
    expect(rounded(index)).toEqual([0, 0, 0.99])
  })

  it('measures the deepest fall from a peak', () => {
    const { curves } = comparePortfolios([old, young], false)
    expect(rounded(curves.map((c) => c.drawdown))).toEqual([-10, 0])
  })

  it('has nothing to draw for portfolios created today', () => {
    const today: PortfolioHistory = { dates: ['2026-01-08'], values: [10_000], benchmark: [null] }
    const { dates, curves } = comparePortfolios([today, today], false)
    expect(dates).toHaveLength(1)
    expect(curves[0]).toMatchObject({ change: 0, gain: 0, index: null, drawdown: 0 })
    expect(comparePortfolios([], false).dates).toEqual([])
  })
})
