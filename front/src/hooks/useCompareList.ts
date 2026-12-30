import { useSyncExternalStore } from 'react'
import type { Period } from '../api'

/** Most stocks the comparator takes at once (its table and the chart grid read the same list). */
// Also the most charts the comparator can draw side by side (see ChartGrid).
export const COMPARE_MAX = 6

const KEY = 'tradehelper:compare'
const listeners = new Set<() => void>()

/** Links, local storage and the watchlist must agree on which stocks fit, in display order. */
export function comparisonSymbols(values: readonly unknown[]): string[] {
  const picked = new Set<string>()
  for (const raw of values) {
    if (typeof raw !== 'string') continue
    const symbol = raw.trim().toUpperCase()
    if (symbol) picked.add(symbol)
    if (picked.size === COMPARE_MAX) break
  }
  return [...picked]
}

function load(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(raw) ? comparisonSymbols(raw) : []
  } catch {
    return []
  }
}

let current = load()

function write(next: string[]) {
  current = comparisonSymbols(next)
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
  const symbols = useSyncExternalStore(subscribe, () => current, () => current)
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

export function readComparison(params: URLSearchParams) {
  const range = params.get('period')
  const period: Period = range === '1M' || range === '6M' || range === '5Y' ? range : '1Y'
  const view = params.get('view') === 'charts' ? 'charts' : 'table'
  const symbols = comparisonSymbols((params.get('s') ?? '').split(','))
  return { symbols, view, period } as const
}

export function comparisonParams(symbols: string[], view: 'table' | 'charts' = 'table', period: Period = '1Y') {
  const params = new URLSearchParams()
  const selection = comparisonSymbols(symbols)
  if (selection.length) params.set('s', selection.join(','))
  if (view === 'charts') params.set('view', view)
  if (period !== '1Y') params.set('period', period)
  return params
}

/** Comparator link for a list of symbols. */
export function compareUrl(symbols: string[], view?: 'charts' | 'table', period?: Period) {
  const query = comparisonParams(symbols, view, period).toString()
  return query ? `/compare?${query}` : '/compare'
}
