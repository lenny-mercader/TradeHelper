import type { IChartApi, ISeriesApi, SeriesType, UTCTimestamp } from 'lightweight-charts'
import type { Bar } from '../../trading/bars'
import type { TimeAxis } from '../../trading/drawings'

type Member = {
  chart: IChartApi
  series: () => ISeriesApi<SeriesType> | null
  bars: () => Bar[]
  axis: () => TimeAxis
}

/** Ignore range events this long after setting a range ourselves (they echo asynchronously). */
const ECHO_MS = 120

/**
 * Links the charts of a grid: the visible period and the crosshair follow the chart the user
 * moves. Times are absolute (see bars.ts), so stocks with different trading days line up by date.
 */
export class SyncHub {
  private members = new Map<string, Member>()
  private mutedUntil = new Map<string, number>()

  register(id: string, member: Member): () => void {
    this.members.set(id, member)
    return () => {
      if (this.members.get(id) === member) this.members.delete(id)
    }
  }

  range(from: string, range: { from: number; to: number }) {
    if ((this.mutedUntil.get(from) ?? 0) > Date.now()) return
    for (const [id, m] of this.members) {
      if (id === from || !m.bars().length) continue
      this.mutedUntil.set(id, Date.now() + ECHO_MS)
      try {
        m.chart.timeScale().setVisibleRange({ from: range.from as UTCTimestamp, to: range.to as UTCTimestamp })
      } catch {
        // outside this chart's data (e.g. before its listing): leave it as it is
      }
    }
  }

  crosshair(from: string, time: number | null) {
    for (const [id, m] of this.members) {
      if (id === from) continue
      const series = m.series()
      const bars = m.bars()
      if (time === null || !series || !bars.length) {
        m.chart.clearCrosshairPosition()
        continue
      }
      const bar = bars[m.axis().barIndexAt(time)]
      m.chart.setCrosshairPosition(bar.close, bar.time as UTCTimestamp, series)
    }
  }
}
