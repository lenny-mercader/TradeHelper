import { describe, expect, it } from 'vitest'
import { percentTicks } from './chartTicks'

describe('percentTicks', () => {
  it('stays close to the values', () => {
    expect(percentTicks([-25, 41])).toEqual([-30, -20, -10, 0, 10, 20, 30, 40, 50])
  })

  it('always holds zero and covers every value', () => {
    for (const values of [[3, 9], [-0.4, -0.1], [-80, 1250], [0.02, 0.05], [-7, 7]]) {
      const ticks = percentTicks(values)
      expect(ticks).toContain(0)
      expect(ticks[0]).toBeLessThanOrEqual(Math.min(...values))
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(Math.max(...values))
      expect(ticks.length).toBeLessThanOrEqual(9)
    }
  })

  it('has an axis even when nothing moved', () => {
    expect(percentTicks([0, 0])).toEqual([-1, 0, 1])
    expect(percentTicks([])).toEqual([-1, 0, 1])
  })
})
