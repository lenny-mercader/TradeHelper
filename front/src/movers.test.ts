import { describe, expect, it } from 'vitest'
import type { Quote } from './api'
import { splitGainersLosers } from './movers'

const quote = (symbol: string, change_percent: number | null) => ({ symbol, change_percent }) as Quote

describe('splitGainersLosers', () => {
  it('puts a falling stock with the losers even in a short list', () => {
    const { gainers, losers } = splitGainersLosers([quote('NVDA', 1.89), quote('STAK', -5.21), quote('GOOG', -1)])
    expect(gainers.map((q) => q.symbol)).toEqual(['NVDA'])
    expect(losers.map((q) => q.symbol)).toEqual(['STAK', 'GOOG'])
  })

  it('keeps the 5 largest moves each way and skips flat or unknown ones', () => {
    const quotes = [0, 1, 2, 3, 4, 5, 6, -1, -2, null].map((c, i) => quote(`S${i}`, c))
    const { gainers, losers } = splitGainersLosers(quotes)
    expect(gainers.map((q) => q.change_percent)).toEqual([6, 5, 4, 3, 2])
    expect(losers.map((q) => q.change_percent)).toEqual([-2, -1])
  })
})
