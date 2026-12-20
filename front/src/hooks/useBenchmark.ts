import { useSyncExternalStore } from 'react'
import { BENCHMARKS, type Benchmark } from '../api'

const KEY = 'tradehelper:benchmark' // shared by the portfolio, the simulator and the compare bar

const listeners = new Set<() => void>()

function read(): Benchmark {
  try {
    const saved = localStorage.getItem(KEY)
    return saved && saved in BENCHMARKS ? (saved as Benchmark) : 'sp500'
  } catch {
    return 'sp500'
  }
}

function pick(b: Benchmark) {
  try {
    localStorage.setItem(KEY, b)
  } catch {
    // private browsing: not remembered
  }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The index portfolios are compared with (S&P 500 by default): one choice for every component, remembered on this device. */
export function useBenchmark(): [Benchmark, (b: Benchmark) => void] {
  return [useSyncExternalStore(subscribe, read), pick]
}
