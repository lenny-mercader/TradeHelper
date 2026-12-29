import type { PortfolioHistory } from './api'

/** One portfolio over the compared period; every change is in %, from the period's first day. */
export type ComparedCurve = {
  /** One per day of the axis; null before the portfolio existed. */
  values: (number | null)[]
  change: number
  /** EUR. */
  gain: number
  /** The index over the same days. */
  index: number | null
  /** The deepest fall from a peak (0 or less). */
  drawdown: number
}

/** A portfolio's daily figures on another axis: a day it has none for keeps the last one known. */
function onAxis(axis: string[], dates: string[], values: (number | null)[]): (number | null)[] {
  let last: number | null = null
  let next = 0
  return axis.map((day) => {
    for (; next < dates.length && dates[next] <= day; next++) last = values[next] ?? last
    return last
  })
}

/** Change in % from the first known figure. */
function rebased(values: (number | null)[]): (number | null)[] {
  const base = values.find((v) => v !== null)
  return values.map((v) => (v === null || !base ? null : (v / base - 1) * 100))
}

const latest = (values: (number | null)[]) => values.findLast((v) => v !== null) ?? null

function deepestFall(changes: (number | null)[]): number {
  let peak = 0
  let deepest = 0
  for (const change of changes) {
    if (change === null) continue
    const level = 100 + change
    peak = Math.max(peak, level)
    if (peak > 0) deepest = Math.min(deepest, (level / peak - 1) * 100)
  }
  return deepest
}

/**
 * Puts portfolios of any age and starting cash on one chart. Each counts from its own first day, or,
 * with `common`, all of them from the day the youngest started: the only fair race between them.
 */
export function comparePortfolios(histories: PortfolioHistory[], common: boolean) {
  const starts = histories.map((h) => h.dates[0]).toSorted()
  const from = (common ? starts.at(-1) : starts[0]) ?? ''
  const dates = [...new Set(histories.flatMap((h) => h.dates))].filter((d) => d >= from).toSorted()
  const curves = histories.map((h): ComparedCurve => {
    const amounts = onAxis(dates, h.dates, h.values)
    const values = rebased(amounts)
    return {
      values,
      change: latest(values) ?? 0,
      gain: (latest(amounts) ?? 0) - (amounts.find((v) => v !== null) ?? 0),
      index: latest(rebased(onAxis(dates, h.dates, h.benchmark))),
      drawdown: deepestFall(values),
    }
  })
  // The index is drawn once, over the whole period: the oldest portfolio's covers it.
  const oldest = histories.find((h) => h.dates[0] === starts[0])
  const index = oldest ? rebased(onAxis(dates, oldest.dates, oldest.benchmark)) : []
  return { dates, curves, index }
}
