import { useState } from 'react'
import { BENCHMARKS, type Benchmark } from '../api'

const KEY = 'tradehelper:benchmark' // shared by the portfolio and the simulator

/** The index portfolios are compared with, remembered on this device (S&P 500 by default). */
export function useBenchmark(): [Benchmark, (b: Benchmark) => void] {
  const [value, setValue] = useState<Benchmark>(() => {
    const saved = localStorage.getItem(KEY)
    return saved && saved in BENCHMARKS ? (saved as Benchmark) : 'sp500'
  })
  const pick = (b: Benchmark) => {
    localStorage.setItem(KEY, b)
    setValue(b)
  }
  return [value, pick]
}
