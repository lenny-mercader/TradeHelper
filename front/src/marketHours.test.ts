import { describe, expect, it } from 'vitest'
import { marketOfCurrency, marketStatus, sessionInProgress } from './marketHours'

// Thursday 17 December 2026 (winter: New York UTC-5, Paris UTC+1, Tokyo UTC+9).
const at = (iso: string) => new Date(iso)

describe('marketStatus', () => {
  it('follows New York hours, with its pre-market', () => {
    expect(marketStatus('United States', at('2026-12-17T08:59:00Z'))).toBe('closed') // 03:59
    expect(marketStatus('United States', at('2026-12-17T09:00:00Z'))).toBe('pre') // 04:00
    expect(marketStatus('United States', at('2026-12-17T14:30:00Z'))).toBe('open') // 09:30
    expect(marketStatus('United States', at('2026-12-17T20:59:00Z'))).toBe('open') // 15:59
    expect(marketStatus('United States', at('2026-12-17T21:00:00Z'))).toBe('closed') // 16:00
  })

  it('uses each market its own time zone', () => {
    expect(marketStatus('France', at('2026-12-17T07:59:00Z'))).toBe('closed') // 08:59 Paris
    expect(marketStatus('France', at('2026-12-17T08:00:00Z'))).toBe('open')
    expect(marketStatus('Japan', at('2026-12-17T01:00:00Z'))).toBe('open') // 10:00 Tokyo
    expect(marketStatus('Japan', at('2026-12-17T07:00:00Z'))).toBe('closed') // 16:00 Tokyo
  })

  it('closes markets at weekends, but not cryptocurrencies', () => {
    expect(marketStatus('United States', at('2026-12-19T16:00:00Z'))).toBe('closed') // Saturday
    expect(marketStatus('Crypto', at('2026-12-19T16:00:00Z'))).toBe('always')
  })

  it('knows no hours for an unknown market', () => {
    expect(marketStatus('Atlantis')).toBeNull()
    expect(marketStatus(null)).toBeNull()
  })
})

describe('marketOfCurrency', () => {
  it('maps a quote currency to its market', () => {
    expect(marketOfCurrency('USD')).toBe('United States')
    expect(marketOfCurrency('JPY')).toBe('Japan')
    expect(marketOfCurrency('XYZ')).toBeNull()
  })
})

describe('sessionInProgress', () => {
  it('is true for today’s price while the market is open', () => {
    const now = at('2026-12-18T12:00:00Z') // Friday, 13:00 in Amsterdam
    expect(sessionInProgress('Netherlands', '2026-12-18', now)).toBe(true)
    expect(sessionInProgress('Netherlands', '2026-12-17', now)).toBe(false)
    expect(sessionInProgress('United States', '2026-12-18', now)).toBe(false) // not open yet
    expect(sessionInProgress('Crypto', '2026-12-18', now)).toBe(false)
  })
})
