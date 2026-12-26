import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadFresh } from './loadFresh'

const reload = vi.fn()
const gone = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'))

function setUp(onLine: boolean) {
  const store = new Map<string, string>()
  vi.stubGlobal('navigator', { onLine })
  vi.stubGlobal('window', { location: { reload } })
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  })
}

describe('loadFresh', () => {
  beforeEach(() => setUp(true))
  afterEach(() => {
    vi.unstubAllGlobals()
    reload.mockReset()
  })

  it('gives what was loaded', async () => {
    await expect(loadFresh(() => Promise.resolve('charts'))).resolves.toBe('charts')
    expect(reload).not.toHaveBeenCalled()
  })

  it('reloads the page once when the file is gone, then lets the error through', async () => {
    void loadFresh(gone)
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    await expect(loadFresh(gone)).rejects.toThrow('Failed to fetch')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload offline: the page would be lost', async () => {
    setUp(false)
    await expect(loadFresh(gone)).rejects.toThrow('Failed to fetch')
    expect(reload).not.toHaveBeenCalled()
  })
})
