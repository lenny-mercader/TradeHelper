import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, realApi } from './api'
import { setPriceMode, storedPriceMode } from './hooks/useSettings'

const asked: string[] = []

describe('simulator portfolio', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is named in every address once chosen, and left to the server otherwise', async () => {
    const paths: string[] = []
    vi.stubGlobal('localStorage', { getItem: () => null })
    vi.stubGlobal('fetch', (path: string) => {
      paths.push(path)
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([]) })
    })
    const order = { symbol: 'AAPL' } as Parameters<typeof api.placeOrder>[0]
    const all = (id: number | null) =>
      Promise.all([
        api.portfolio('sp500', id),
        api.portfolioHistory('sp500', id),
        api.orders(id),
        api.placeOrder(order, id),
        api.resetPortfolio(id),
      ])
    await all(7)
    expect(paths.map((p) => new URL(p, 'http://x').searchParams.get('portfolio'))).toEqual(Array(5).fill('7'))
    paths.length = 0
    await all(null)
    expect(paths.filter((p) => p.includes('portfolio='))).toEqual([])
  })
})

describe('preferred price', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    asked.length = 0
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    })
    vi.stubGlobal('fetch', (path: string) => {
      asked.push(path)
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([]) })
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  const everyPrice = () =>
    Promise.all([
      api.instrument('AAPL'),
      api.live('AAPL'),
      api.history('AAPL'),
      api.profile('AAPL'),
      api.watchlist(),
      api.watchFigures(),
      api.movers(),
      api.heatmap(100, { kind: 'country', value: 'France' }),
      api.compare(['AAPL', 'MC.PA']),
      api.compareFigures(['AAPL']),
      api.performance(['AAPL'], '1Y'),
      api.portfolio(),
      api.portfolioHistory(),
      api.catalog({ sort: 'market_cap', order: 'desc', page: 1 }),
      realApi.summary(null),
      realApi.summary(3),
      realApi.history(null, 'sp500'),
    ])

  it('is the live price unless the visitor chose the close', async () => {
    expect(storedPriceMode()).toBe('live')
    await everyPrice()
    expect(asked.filter((path) => path.includes('price='))).toEqual([])
  })

  it('asks every price for the close once chosen, with a valid address', async () => {
    setPriceMode('close')
    await everyPrice()
    for (const path of asked) {
      expect(new URL(path, 'http://x').searchParams.get('price')).toBe('close')
      expect(path.split('?')).toHaveLength(2)
    }
    setPriceMode('live')
    expect(storedPriceMode()).toBe('live')
  })

  it('leaves alerts and the market bar live', async () => {
    setPriceMode('close')
    await Promise.all([api.alerts(), api.macro(), api.chart('AAPL', '1D')])
    expect(asked.some((path) => path.includes('price='))).toBe(false)
  })
})
