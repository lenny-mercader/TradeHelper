import { describe, expect, it } from 'vitest'
import { sizePosition } from './sizing'

describe('sizePosition', () => {
  it('risks the set share of the capital at the stop', () => {
    // 10 000 € at 1 %: 100 € of risk; 5 € per share from 100 to 95: 20 shares.
    const s = sizePosition(10_000, 1, 100, 95, 115, 1)!
    expect(s.shares).toBe(20)
    expect(s.valueEur).toBe(2000)
    expect(s.capitalPercent).toBe(20)
    expect(s.reward).toBe(3)
  })

  it('converts a dollar stop distance to euros', () => {
    // 4 $ per share at 0.5 € per $: 2 € each, 50 € of risk: 25 shares.
    expect(sizePosition(5000, 1, 200, 196, null, 0.5)!.shares).toBe(25)
  })

  it('refuses a stop at or above the entry', () => {
    expect(sizePosition(10_000, 1, 100, 100, null, 1)).toBeNull()
  })
})
