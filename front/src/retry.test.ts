import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'

const relay = (status: number) =>
  new Response('ROUTER_EXTERNAL_TARGET_ERROR', { status, headers: { 'content-type': 'text/plain' } })
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** Answers in turn, the last one again and again. */
const answers = (...list: (() => Response)[]) => {
  const fetch = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>()
  for (const answer of list.slice(0, -1)) fetch.mockImplementationOnce(async () => answer())
  fetch.mockImplementation(async () => list[list.length - 1]())
  vi.stubGlobal('fetch', fetch)
  return fetch
}

describe('asking again when the relay failed', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('localStorage', { getItem: () => null })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it.each([502, 503, 504])('reads once more after a %i, a second later', async (status) => {
    const fetch = answers(
      () => relay(status),
      () => json([{ symbol: 'AAPL' }]),
    )
    const got = api.watchlist()
    await vi.advanceTimersByTimeAsync(900)
    expect(fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(200)
    expect(await got).toEqual([{ symbol: 'AAPL' }])
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('gives up after the second failure', async () => {
    const fetch = answers(() => relay(502))
    const got = expect(api.watchlist()).rejects.toThrow('HTTP 502')
    await vi.advanceTimersByTimeAsync(5000)
    await got
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('never sends a change twice', async () => {
    const fetch = answers(() => relay(502))
    const failed = [
      expect(api.follow('AAPL')).rejects.toThrow('HTTP 502'),
      expect(api.unfollow('AAPL')).rejects.toThrow('HTTP 502'),
      expect(api.createAlert({ symbol: 'AAPL', direction: 'above', price: 1 })).rejects.toThrow(),
      expect(api.resetPortfolio()).rejects.toThrow('HTTP 502'),
    ]
    await vi.advanceTimersByTimeAsync(5000)
    await Promise.all(failed)
    expect(fetch).toHaveBeenCalledTimes(failed.length)
  })

  it("shows the server's own errors at once", async () => {
    const unavailable = answers(() => json({ detail: 'Try again later' }, 503))
    await expect(api.watchlist()).rejects.toThrow('Try again later')
    expect(unavailable).toHaveBeenCalledTimes(1)
    const crash = answers(() => relay(500))
    await expect(api.watchlist()).rejects.toThrow('HTTP 500')
    expect(crash).toHaveBeenCalledTimes(1)
  })
})
