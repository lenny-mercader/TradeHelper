import { describe, expect, it } from 'vitest'
import { formatCompact, formatCompactLocal, formatHeadline } from './format'

const nb = (s: string) => s.replace(/[  ]/g, ' ')

describe('formatCompact', () => {
  it('never goes beyond milliards (no ambiguous "Bn")', () => {
    expect(nb(formatCompact(4.67e12))).toBe('4 670 Md')
    expect(nb(formatCompactLocal(4.67e12, 'EUR'))).toBe('4 670 Md €')
  })

  it('keeps about three significant digits', () => {
    expect(nb(formatCompact(248_020_000_000))).toBe('248 Md')
    expect(nb(formatCompact(31_200_000))).toBe('31,2 M')
    expect(nb(formatCompact(2_600_000))).toBe('2,6 M')
    expect(nb(formatCompact(364_500))).toBe('365 k')
    expect(nb(formatCompact(9_500))).toBe('9 500')
  })

  it('writes the currency symbol after the amount', () => {
    expect(nb(formatCompactLocal(1.5e9, 'USD'))).toBe('1,5 Md $US')
  })
})

describe('formatHeadline', () => {
  it('has only full spaces, for a theme that sets one figure per flap', () => {
    expect(formatHeadline(1234567.8)).toBe('1\u00a0234\u00a0567,80\u00a0€')
  })
})
