import type { CanvasRenderingTarget2D } from 'fancy-canvas'
import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  PrimitiveHoveredItem,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts'
import { type Bar, barSpacing } from './bars'
import { priceDecimals } from './scale'

export type DrawingTool =
  | 'trend'
  | 'ray'
  | 'extended'
  | 'hline'
  | 'vline'
  | 'arrow'
  | 'channel'
  | 'rect'
  | 'fib'
  | 'measure'
  | 'text'
  | 'pen'

/** Tools placed with two clicks. */
export const TWO_POINTS: DrawingTool[] = ['trend', 'ray', 'extended', 'arrow', 'rect', 'fib', 'measure']

/** Tools placed with three clicks: the parallel channel (its base line, then its width). */
export const THREE_POINTS: DrawingTool[] = ['channel']

/** How many clicks place a drawing of this tool (the pen draws while the button is held). */
export const pointsOf = (tool: DrawingTool) => (THREE_POINTS.includes(tool) ? 3 : TWO_POINTS.includes(tool) ? 2 : 1)

/** A point on the chart: a time (seconds, as in bars.ts) and a price in the stock's currency. */
export type Point = { time: number; price: number }

export type Drawing = {
  id: string
  tool: DrawingTool
  points: Point[]
  text?: string
  /** Shared by a drawing and its copies on the other charts ("draw on all"), to erase them together. */
  group?: string
  /** Chosen color (CSS); the default colors when absent. */
  color?: string
}

/** A position in a chart's plot area, as fractions of its width and height (0 to 1 inside it). */
export type Fraction = { fx: number; fy: number }

/**
 * A drawing carried over to another chart at the same place on screen: each point goes where it
 * sits in the source plot area (e.g. 20 % from the left, 30 % from the top), whatever the price
 * and time scales of the target. The copy is then anchored to the target's own dates and prices.
 * Null when a point can't be placed (a chart without data or size).
 */
export function transposeDrawing(
  drawing: Drawing,
  toFraction: (point: Point) => Fraction | null,
  fromFraction: (fraction: Fraction) => Point | null,
  id: string,
): Drawing | null {
  const points: Point[] = []
  for (const p of drawing.points) {
    const fraction = toFraction(p)
    const point = fraction && fromFraction(fraction)
    if (!point) return null
    points.push(point)
  }
  return { ...drawing, id, points }
}

/** Drawings are saved per stock in this browser. */
export const drawingsKey = (symbol: string) => `th:drawings:${symbol}`

export function readDrawings(symbol: string): Drawing[] {
  try {
    return JSON.parse(localStorage.getItem(drawingsKey(symbol)) ?? '[]') as Drawing[]
  } catch {
    return []
  }
}

export function saveDrawings(symbol: string, drawings: Drawing[]) {
  try {
    if (drawings.length) localStorage.setItem(drawingsKey(symbol), JSON.stringify(drawings))
    else localStorage.removeItem(drawingsKey(symbol))
  } catch {
    // storage unavailable: drawings live until the page is closed
  }
}

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]

export type DrawingColors = { line: string; fill: string; text: string; fib: string[]; up?: string; down?: string }

/**
 * Maps times to the chart's logical (bar index) axis and back, including between bars and
 * beyond either end, so drawings stay anchored to dates whatever the time frame or zoom.
 */
export class TimeAxis {
  private times: number[]
  private spacing: number

  constructor(bars: Bar[]) {
    this.times = bars.map((b) => b.time)
    this.spacing = barSpacing(bars)
  }

  toLogical(time: number): number {
    const t = this.times
    if (!t.length) return 0
    if (time <= t[0]) return (time - t[0]) / this.spacing
    const last = t.length - 1
    if (time >= t[last]) return last + (time - t[last]) / this.spacing
    let lo = 0
    let hi = last
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (t[mid] <= time) lo = mid
      else hi = mid
    }
    return lo + (time - t[lo]) / (t[hi] - t[lo])
  }

  toTime(logical: number): number {
    const t = this.times
    if (!t.length) return 0
    if (logical <= 0) return t[0] + logical * this.spacing
    const last = t.length - 1
    if (logical >= last) return t[last] + (logical - last) * this.spacing
    const i = Math.floor(logical)
    return t[i] + (logical - i) * (t[i + 1] - t[i])
  }

  /** The bar at or just before `time` (for crosshair sync). */
  barIndexAt(time: number): number {
    return Math.max(0, Math.min(this.times.length - 1, Math.floor(this.toLogical(time))))
  }
}

type XY = { x: number; y: number }

/** Where the line from a through b leaves the plot area (x = 0 or x = width); far down/up if vertical. */
function edge(a: XY, b: XY, width: number): XY {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (Math.abs(dx) < 1e-6) return { x: a.x, y: dy >= 0 ? 1e5 : -1e5 }
  const t = ((dx > 0 ? width : 0) - a.x) / dx
  return { x: a.x + t * dx, y: a.y + t * dy }
}

function distanceToSegment(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

const HIT_TOLERANCE = 6

/**
 * Every drawing of one chart, rendered as a single series primitive (above the series), with
 * a preview of the drawing in progress and hit testing for the eraser.
 */
export class DrawingLayer implements ISeriesPrimitive<Time> {
  drawings: Drawing[] = []
  preview: Drawing | null = null
  private axis: TimeAxis = new TimeAxis([])
  private chart: IChartApi | null = null
  private series: ISeriesApi<SeriesType> | null = null
  private requestUpdate: (() => void) | null = null
  private colors: DrawingColors
  private readonly views: IPrimitivePaneView[]

  /** Prices in labels (horizontal line, Fibonacci, measure): off where the axis is not a price (overlay in %). */
  private priceLabels: boolean
  /** "12 bars", in the page's language (measure tool). */
  private barsLabel: (n: number) => string

  constructor(
    colors: DrawingColors,
    {
      priceLabels = true,
      barsLabel = (n: number) => String(n),
    }: { priceLabels?: boolean; barsLabel?: (n: number) => string } = {},
  ) {
    this.colors = colors
    this.priceLabels = priceLabels
    this.barsLabel = barsLabel
    this.views = [{ zOrder: () => 'top', renderer: () => this.renderer() }]
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi
    this.series = param.series as ISeriesApi<SeriesType>
    this.requestUpdate = param.requestUpdate
  }

  detached(): void {
    this.chart = null
    this.series = null
    this.requestUpdate = null
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views
  }

  setAxis(axis: TimeAxis) {
    this.axis = axis
    this.redraw()
  }

  setDrawings(drawings: Drawing[]) {
    this.drawings = drawings
    this.redraw()
  }

  setPreview(preview: Drawing | null) {
    this.preview = preview
    this.redraw()
  }

  redraw() {
    this.requestUpdate?.()
  }

  /** Size of the main plot area (where the price series and the drawings are). */
  paneSize(): { width: number; height: number } | null {
    return this.chart?.paneSize(0) ?? null
  }

  /** Chart pixel position -> point (time, price). Null outside the price scale. */
  pointAt(x: number, y: number): Point | null {
    if (!this.chart || !this.series) return null
    const logical = this.chart.timeScale().coordinateToLogical(x)
    const price = this.series.coordinateToPrice(y)
    if (logical === null || price === null) return null
    return { time: this.axis.toTime(logical), price }
  }

  /** Where a point sits in the main plot area, as fractions of its size. */
  toFraction(p: Point): Fraction | null {
    const xy = this.xy(p)
    const size = this.chart?.paneSize(0)
    if (!xy || !size?.width || !size.height) return null
    return { fx: xy.x / size.width, fy: xy.y / size.height }
  }

  /** The point at that place of the main plot area. */
  fromFraction({ fx, fy }: Fraction): Point | null {
    const size = this.chart?.paneSize(0)
    if (!size?.width || !size.height) return null
    return this.pointAt(fx * size.width, fy * size.height)
  }

  private xy(p: Point): XY | null {
    if (!this.chart || !this.series) return null
    const x = this.chart.timeScale().logicalToCoordinate(this.axis.toLogical(p.time) as Logical)
    const y = this.series.priceToCoordinate(p.price)
    return x === null || y === null ? null : { x, y }
  }

  /** Id of the drawing under the pointer, if any. */
  hit(x: number, y: number): string | null {
    for (let i = this.drawings.length - 1; i >= 0; i--) {
      const d = this.drawings[i]
      if (this.isNear(d, { x, y })) return d.id
    }
    return null
  }

  /**
   * Only while erasing: a hovered primitive takes the click for itself, so drawing a new shape
   * over an existing one would otherwise do nothing.
   */
  private erasing = false

  setErasing(erasing: boolean) {
    this.erasing = erasing
  }

  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    if (!this.erasing) return null
    const id = this.hit(x, y)
    return id ? { externalId: id, zOrder: 'top', cursorStyle: 'pointer' } : null
  }

  private isNear(d: Drawing, p: XY): boolean {
    const pts = d.points.map((q) => this.xy(q))
    if (pts.some((q) => q === null)) return false
    const [a, b] = pts as XY[]
    switch (d.tool) {
      case 'hline':
        return Math.abs(p.y - a.y) <= HIT_TOLERANCE
      case 'vline':
        return Math.abs(p.x - a.x) <= HIT_TOLERANCE
      case 'ray':
      case 'extended': {
        const width = this.chart?.paneSize(0).width ?? 0
        const from = d.tool === 'ray' ? a : edge(b, a, width)
        return distanceToSegment(p, from, edge(a, b, width)) <= HIT_TOLERANCE
      }
      case 'arrow':
        return distanceToSegment(p, a, b) <= HIT_TOLERANCE
      case 'channel': {
        const lines = this.channelLines(d)
        return !!lines && lines.some(([u, v]) => distanceToSegment(p, u, v) <= HIT_TOLERANCE)
      }
      case 'measure':
      case 'trend':
        return distanceToSegment(p, a, b) <= HIT_TOLERANCE
      case 'pen': {
        const xy = pts as XY[]
        return xy.some((q, i) => i > 0 && distanceToSegment(p, xy[i - 1], q) <= HIT_TOLERANCE)
      }
      case 'text':
        return p.x >= a.x - 4 && p.x <= a.x + 8 * (d.text?.length ?? 1) + 4 && Math.abs(p.y - a.y) <= 12
      case 'rect':
      case 'fib': {
        const left = Math.min(a.x, b.x) - HIT_TOLERANCE
        const right = (d.tool === 'fib' ? Infinity : Math.max(a.x, b.x)) + HIT_TOLERANCE
        const top = Math.min(a.y, b.y) - HIT_TOLERANCE
        const bottom = Math.max(a.y, b.y) + HIT_TOLERANCE
        return p.x >= left && p.x <= right && p.y >= top && p.y <= bottom
      }
    }
  }

  private renderer(): IPrimitivePaneRenderer {
    const items = this.preview ? [...this.drawings, this.preview] : this.drawings
    return {
      draw: (target: CanvasRenderingTarget2D) => {
        target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
          for (const d of items) this.paint(ctx, mediaSize.width, mediaSize.height, d, d === this.preview)
        })
      },
    }
  }

  /** The base line of a channel and its parallel through the third point (pixels); only the base while placing. */
  private channelLines(d: Drawing): [XY, XY][] | null {
    const [p0, p1, p2] = d.points
    const a = this.xy(p0)
    const b = this.xy(p1)
    if (!a || !b) return null
    if (!p2) return [[a, b]]
    // Offset in price at the third point's time, so the channel stays anchored to prices when zooming.
    const l0 = this.axis.toLogical(p0.time)
    const l1 = this.axis.toLogical(p1.time)
    const l2 = this.axis.toLogical(p2.time)
    const onBase = l1 === l0 ? p0.price : p0.price + ((p1.price - p0.price) * (l2 - l0)) / (l1 - l0)
    const offset = p2.price - onBase
    const c = this.xy({ time: p0.time, price: p0.price + offset })
    const e = this.xy({ time: p1.time, price: p1.price + offset })
    return c && e
      ? [
          [a, b],
          [c, e],
        ]
      : [[a, b]]
  }

  private paint(ctx: CanvasRenderingContext2D, width: number, height: number, d: Drawing, isPreview: boolean) {
    const pts = d.points.map((q) => this.xy(q))
    if (pts.some((q) => q === null)) return
    const [a, b] = pts as XY[]
    const c = this.colors
    ctx.save()
    ctx.lineWidth = 1.5
    const line = d.color ?? c.line
    ctx.strokeStyle = line
    ctx.fillStyle = d.color ?? c.text
    ctx.font = '11px system-ui, sans-serif'
    if (isPreview && d.tool !== 'pen') ctx.setLineDash([5, 4])

    switch (d.tool) {
      case 'ray':
      case 'extended': {
        const from = d.tool === 'ray' ? a : edge(b, a, width)
        const to = edge(a, b, width)
        ctx.beginPath()
        ctx.moveTo(from.x, from.y)
        ctx.lineTo(to.x, to.y)
        ctx.stroke()
        this.handles(ctx, [a, b], line)
        break
      }
      case 'vline':
        ctx.beginPath()
        ctx.moveTo(a.x, 0)
        ctx.lineTo(a.x, height)
        ctx.stroke()
        break
      case 'arrow': {
        const angle = Math.atan2(b.y - a.y, b.x - a.x)
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        for (const side of [-1, 1]) {
          ctx.moveTo(b.x, b.y)
          ctx.lineTo(b.x - 11 * Math.cos(angle + side * 0.45), b.y - 11 * Math.sin(angle + side * 0.45))
        }
        ctx.stroke()
        break
      }
      case 'channel': {
        const lines = this.channelLines(d)
        if (!lines) break
        if (lines.length === 2) {
          const [[p, q], [r, s]] = lines
          ctx.fillStyle = d.color ?? c.fill
          if (d.color) ctx.globalAlpha = 0.12
          ctx.beginPath()
          ctx.moveTo(p.x, p.y)
          ctx.lineTo(q.x, q.y)
          ctx.lineTo(s.x, s.y)
          ctx.lineTo(r.x, r.y)
          ctx.closePath()
          ctx.fill()
          ctx.globalAlpha = 1
        }
        for (const [u, v] of lines) {
          ctx.beginPath()
          ctx.moveTo(u.x, u.y)
          ctx.lineTo(v.x, v.y)
          ctx.stroke()
        }
        break
      }
      case 'measure': {
        const [p0, p1] = d.points
        const change = p1.price - p0.price
        const color = d.color ?? (change >= 0 ? (c.up ?? '#26a69a') : (c.down ?? '#ef5350'))
        const bars = Math.round(Math.abs(this.axis.toLogical(p1.time) - this.axis.toLogical(p0.time)))
        const left = Math.min(a.x, b.x)
        const top = Math.min(a.y, b.y)
        const boxHeight = Math.abs(b.y - a.y)
        ctx.fillStyle = color
        ctx.globalAlpha = 0.15
        ctx.fillRect(left, top, Math.abs(b.x - a.x), boxHeight)
        ctx.globalAlpha = 1
        ctx.strokeStyle = color
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
        const sign = change >= 0 ? '+' : '−'
        const pct = p0.price ? (Math.abs(change) / Math.abs(p0.price)) * 100 : 0
        const label = this.priceLabels
          ? `${sign}${formatPrice(Math.abs(change))} (${sign}${pct.toFixed(2)} %) · ${this.barsLabel(bars)}`
          : `${sign}${formatPrice(Math.abs(change))} · ${this.barsLabel(bars)}`
        ctx.font = '12px system-ui, sans-serif'
        const w = ctx.measureText(label).width + 10
        // Above the box for a rise, below it for a fall.
        const y = change >= 0 ? top - 22 : top + boxHeight + 4
        ctx.fillRect((a.x + b.x) / 2 - w / 2, y, w, 18)
        ctx.fillStyle = '#fff'
        ctx.fillText(label, (a.x + b.x) / 2 - w / 2 + 5, y + 13)
        break
      }
      case 'pen': {
        const xy = pts as XY[]
        ctx.lineWidth = 2
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        ctx.beginPath()
        xy.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)))
        ctx.stroke()
        break
      }
      case 'trend':
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
        this.handles(ctx, [a, b], line)
        break
      case 'hline':
        ctx.beginPath()
        ctx.moveTo(0, a.y)
        ctx.lineTo(width, a.y)
        ctx.stroke()
        if (this.priceLabels) ctx.fillText(formatPrice(d.points[0].price), 4, a.y - 4)
        break
      case 'rect':
        if (d.color) {
          ctx.globalAlpha = 0.15
          ctx.fillStyle = d.color
        } else {
          ctx.fillStyle = c.fill
        }
        ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
        ctx.globalAlpha = 1
        ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
        break
      case 'fib': {
        // 0 % at the second point (the end of the move), 100 % at its start, as on most platforms.
        const start = d.points[0].price
        const end = d.points[1].price
        const left = Math.min(a.x, b.x)
        FIB_LEVELS.forEach((level, i) => {
          const price = end + (start - end) * level
          const y = this.series?.priceToCoordinate(price)
          if (y == null) return
          const levelColor = d.color ?? c.fib[i % c.fib.length]
          ctx.strokeStyle = levelColor
          ctx.fillStyle = levelColor
          ctx.beginPath()
          ctx.moveTo(left, y)
          ctx.lineTo(width, y)
          ctx.stroke()
          const label = `${(level * 100).toFixed(1)} %`
          ctx.fillText(this.priceLabels ? `${label} (${formatPrice(price)})` : label, left + 4, y - 3)
        })
        break
      }
      case 'text':
        ctx.font = '13px system-ui, sans-serif'
        ctx.fillText(d.text ?? '', a.x, a.y)
        break
    }
    ctx.restore()
  }

  private handles(ctx: CanvasRenderingContext2D, points: XY[], color: string) {
    ctx.setLineDash([])
    for (const p of points) {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
    }
  }
}

function formatPrice(price: number) {
  return price >= 100 ? price.toFixed(2) : price >= 1 ? price.toFixed(3) : price.toFixed(priceDecimals(price))
}

export const newId = () => Math.random().toString(36).slice(2, 10)
