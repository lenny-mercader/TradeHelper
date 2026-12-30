import { describe, expect, it } from 'vitest'
import { compareUrl, comparisonSymbols, COMPARE_MAX, readComparison } from './useCompareList'

describe('shared comparisons', () => {
  it('fills all slots in display order even when storage contains duplicates or blank entries', () => {
    const raw = [' MC.pa ', null, 'mc.PA', '  ', 'aapl', 12, 'NVDA', 'NVDA', 'BRK-B', '1211.hk', 'TM', 'MSFT']
    const expected = ['MC.PA', 'AAPL', 'NVDA', 'BRK-B', '1211.HK', 'TM']
    expect(comparisonSymbols(raw)).toEqual(expected)
    expect(expected).toHaveLength(COMPARE_MAX)
    expect(readComparison(new URLSearchParams('s=MC.pa,,mc.PA,aapl,nvda,NVDA,brk-b,1211.hk,TM,MSFT')).symbols).toEqual(expected)
  })

  it.each(['1M', '6M', '1Y', '5Y'] as const)('keeps the selection and %s period when switching views', (period) => {
    for (const view of ['table', 'charts'] as const) {
      const url = new URL(compareUrl(['brk-b', 'RMS.PA', 'rms.pa'], view, period), 'https://example.test')
      expect(readComparison(url.searchParams)).toEqual({ symbols: ['BRK-B', 'RMS.PA'], view, period })
    }
  })

  it('preserves the single-stock full screen link and falls back safely on unknown periods', () => {
    expect(compareUrl(['AAPL'], 'charts')).toBe('/compare?s=AAPL&view=charts')
    expect(compareUrl([])).toBe('/compare')
    expect(readComparison(new URLSearchParams('s=tsla&view=bad&period=0'))).toEqual({
      symbols: ['TSLA'], view: 'table', period: '1Y',
    })
  })
})
