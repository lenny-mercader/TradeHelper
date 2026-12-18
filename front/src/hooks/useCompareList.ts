import { useSyncExternalStore } from 'react'

/** Most stocks the comparator takes at once (its table and the chart grid read the same list). */
// Also the most charts the comparator can draw side by side (see ChartGrid).
export const COMPARE_MAX = 6

const KEY = 'tradehelper:compare'
const listeners = new Set<() => void>()

function load(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string').slice(0, COMPARE_MAX) : []
  } catch {
    return []
  }
}

let current = load()

function write(next: string[]) {
  current = [...new Set(next.map((s) => s.toUpperCase()))].slice(0, COMPARE_MAX)
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // storage unavailable: the selection lives for this visit only
  }
  for (const l of listeners) l()
}

// Another tab changed the selection: follow it.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    current = load()
    for (const l of listeners) l()
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * The stocks picked for comparison, shared by every page: add one from the catalogue or a stock
 * page, keep browsing, and the comparator opens with all of them.
 */
export function useCompareList() {
  const symbols = useSyncExternalStore(subscribe, () => current)
  return {
    symbols,
    full: symbols.length >= COMPARE_MAX,
    has: (symbol: string) => symbols.includes(symbol.toUpperCase()),
    toggle: (symbol: string) =>
      write(current.includes(symbol.toUpperCase()) ? current.filter((s) => s !== symbol.toUpperCase()) : [...current, symbol]),
    add: (symbol: string) => write([...current, symbol]),
    remove: (symbol: string) => write(current.filter((s) => s !== symbol.toUpperCase())),
    set: write,
    clear: () => write([]),
  }
}

/** Comparator link for a list of symbols. */
export const compareUrl = (symbols: string[], view?: 'charts') =>
  `/compare?s=${encodeURIComponent(symbols.join(','))}${view ? `&view=${view}` : ''}`
