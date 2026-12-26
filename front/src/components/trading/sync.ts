import type { IChartApi, ISeriesApi, SeriesType, UTCTimestamp } from 'lightweight-charts'
import type { Bar } from '../../trading/bars'
import type { Navigation } from '../../trading/navigate'
import {
  type Drawing,
  type Fraction,
  newId,
  type Point,
  type TimeAxis,
  transposeDrawing,
} from '../../trading/drawings'

type Member = {
  chart: IChartApi
  series: () => ISeriesApi<SeriesType> | null
  bars: () => Bar[]
  axis: () => TimeAxis
  nav: () => Navigation | null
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
    // On its starting view: the others go to theirs, which other trading hours can make different.
    const home = this.members.get(from)?.nav()?.atHome() ?? false
    for (const [id, m] of this.members) {
      if (id === from || !m.bars().length) continue
      this.mutedUntil.set(id, Date.now() + ECHO_MS)
      if (home) {
        m.nav()?.reset()
        continue
      }
      m.nav()?.follow()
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

type Canvas = {
  /** Where a point sits in this chart's plot area, and the point at a place of it. */
  toFraction: (point: Point) => Fraction | null
  fromFraction: (fraction: Fraction) => Point | null
  add: (drawing: Drawing) => void
  removeGroup: (group: string) => void
  clear: () => void
}

/**
 * Drawings across the grid: "draw on all charts" copies a new drawing to every other chart at
 * the same place on screen (see transposeDrawing), erases it with its copies, and the grid can
 * clear every chart at once.
 */
export class DrawHub {
  private canvases = new Map<string, Canvas>()

  register(id: string, canvas: Canvas): () => void {
    this.canvases.set(id, canvas)
    return () => {
      if (this.canvases.get(id) === canvas) this.canvases.delete(id)
    }
  }

  broadcast(from: string, drawing: Drawing) {
    const source = this.canvases.get(from)
    if (!source) return
    for (const [id, target] of this.canvases) {
      if (id === from) continue
      const copy = transposeDrawing(drawing, source.toFraction, target.fromFraction, newId())
      if (copy) target.add(copy)
    }
  }

  removeGroup(from: string, group: string) {
    for (const [id, canvas] of this.canvases) if (id !== from) canvas.removeGroup(group)
  }

  clearAll() {
    for (const canvas of this.canvases.values()) canvas.clear()
  }
}
