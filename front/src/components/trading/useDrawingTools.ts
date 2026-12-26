import { currentLocale } from '../../i18n/locale'
import { MESSAGES } from '../../i18n/messages'
import type { IChartApi, MouseEventParams, Time } from 'lightweight-charts'
import { type RefObject, useEffect, useRef, useState } from 'react'
import {
  type Drawing,
  type DrawingLayer,
  type DrawingTool,
  newId,
  type Point,
  pointsOf,
  readDrawings,
  saveDrawings,
} from '../../trading/drawings'

export type Tool = DrawingTool | 'eraser'

// Pen: a new stroke point once the pointer moved this far (px), at most this many points.
const PEN_STEP_PX = 4
const PEN_MAX_POINTS = 600

type Options = {
  /** The tool in hand, the same on every chart of the grid (which also puts it down on Esc). */
  tool: Tool | null
  chartRef: RefObject<IChartApi | null>
  containerRef: RefObject<HTMLDivElement | null>
  layer: DrawingLayer
  /** Where the drawings are saved (a stock symbol, or the overlay chart's own key). */
  storageKey: string
  /** Color of new drawings; null for the default colors. */
  color: string | null
  /** New drawings get a group (their own id), shared by their copies on the other charts. */
  grouped?: boolean
  /** Called with each new drawing, after it is added (e.g. to copy it to the other charts). */
  onCreate?: (drawing: Drawing) => void
  /** Called before a drawing is erased (e.g. to erase its copies). */
  onErase?: (drawing: Drawing) => void
}

/**
 * Drawing tools of one chart: click tools (lines, shapes, text), the freehand pen, the eraser,
 * Esc to cancel, and the drawings saved in this browser under `storageKey`.
 */
export function useDrawingTools({
  tool,
  chartRef,
  containerRef,
  layer,
  storageKey,
  color,
  grouped = false,
  onCreate,
  onErase,
}: Options) {
  const [drawings, setDrawings] = useState<Drawing[]>(() => readDrawings(storageKey))
  const drawingsRef = useRef(drawings)
  /** Points already placed of the drawing in progress (two- and three-click tools). */
  const pendingRef = useRef<Point[] | null>(null)
  // Latest callbacks, read by the chart event handlers without resubscribing them.
  const optionsRef = useRef({ color, grouped, onCreate, onErase })
  useEffect(() => {
    optionsRef.current = { color, grouped, onCreate, onErase }
  })

  useEffect(() => {
    layer.setDrawings(drawings)
    drawingsRef.current = drawings
    saveDrawings(storageKey, drawings)
  }, [drawings, layer, storageKey])

  const commit = (d: Omit<Drawing, 'id' | 'group' | 'color'>) => {
    const { color: c, grouped: g, onCreate: created } = optionsRef.current
    const id = newId()
    const drawing: Drawing = { ...d, id, ...(g ? { group: id } : {}), ...(c ? { color: c } : {}) }
    setDrawings((ds) => [...ds, drawing])
    created?.(drawing)
  }
  const commitRef = useRef(commit)
  useEffect(() => {
    commitRef.current = commit
  })

  // Click tools, eraser and the preview of a two-point drawing. Clicks are read from the DOM:
  // the chart library drops a second click that comes within 500 ms of the first one (it waits
  // for a double click), which happens when placing the two points of a line quickly.
  useEffect(() => {
    const chart = chartRef.current
    const el = containerRef.current
    if (!chart || !el) return
    layer.setErasing(tool === 'eraser')
    const alive = () => chartRef.current === chart
    let downAt: { x: number; y: number } | null = null
    const at = (e: MouseEvent) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const down = (e: PointerEvent) => {
      downAt = at(e)
    }
    const click = (e: MouseEvent) => {
      if (!tool || tool === 'pen' || e.button !== 0) return
      const { x, y } = at(e)
      // The end of a drag (panning the chart) is not a click on a point.
      if (downAt && Math.hypot(x - downAt.x, y - downAt.y) > 4) return
      const size = layer.paneSize()
      if (!size || x > size.width || y > size.height) return // price/time scales, indicator panes
      if (tool === 'eraser') {
        const id = layer.hit(x, y)
        const hit = drawingsRef.current.find((d) => d.id === id)
        if (!hit) return
        optionsRef.current.onErase?.(hit)
        setDrawings((ds) => ds.filter((d) => d.id !== hit.id))
        return
      }
      const point = layer.pointAt(x, y)
      if (!point) return
      const needed = pointsOf(tool)
      if (needed === 1) {
        const text = tool === 'text' ? window.prompt(MESSAGES[currentLocale()].chart.textPrompt)?.trim() : undefined
        if (tool === 'text' && !text) return
        commitRef.current({ tool, points: [point], text })
        return
      }
      const placed = [...(pendingRef.current ?? []), point]
      if (placed.length < needed) {
        pendingRef.current = placed
        // The point under the pointer stands in for the next one until it is clicked.
        layer.setPreview({ id: 'preview', tool, points: [...placed, point], color: optionsRef.current.color ?? undefined })
        return
      }
      pendingRef.current = null
      layer.setPreview(null)
      commitRef.current({ tool, points: placed })
    }
    const move = (param: MouseEventParams<Time>) => {
      const placed = pendingRef.current
      if (!placed || !tool || tool === 'eraser' || tool === 'pen' || !param.point) return
      const point = layer.pointAt(param.point.x, param.point.y)
      if (point) layer.setPreview({ id: 'preview', tool, points: [...placed, point], color: optionsRef.current.color ?? undefined })
    }
    el.addEventListener('pointerdown', down, true)
    el.addEventListener('click', click, true)
    chart.subscribeCrosshairMove(move)
    return () => {
      // Another tool: the drawing in progress is dropped (a removed chart must not be redrawn).
      if (pendingRef.current && alive()) layer.setPreview(null)
      pendingRef.current = null
      el.removeEventListener('pointerdown', down, true)
      el.removeEventListener('click', click, true)
      chart.unsubscribeCrosshairMove(move)
    }
  }, [tool, layer, chartRef, containerRef])

  // Pen: freehand strokes while the button is held. Dragging no longer pans the chart meanwhile.
  useEffect(() => {
    const el = containerRef.current
    const chart = chartRef.current
    if (tool !== 'pen' || !el || !chart) return
    chart.applyOptions({ handleScroll: { pressedMouseMove: false }, handleScale: { axisPressedMouseMove: false } })
    const alive = () => chartRef.current === chart
    let stroke: Point[] | null = null
    let last: { x: number; y: number } | null = null
    const at = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const preview = (points: Point[]) =>
      layer.setPreview({ id: 'preview', tool: 'pen', points, color: optionsRef.current.color ?? undefined })
    const down = (e: PointerEvent) => {
      const size = layer.paneSize()
      const p = at(e)
      if (e.button !== 0 || !size || p.x > size.width || p.y > size.height) return
      const point = layer.pointAt(p.x, p.y)
      if (!point) return
      stroke = [point]
      last = p
      try {
        el.setPointerCapture(e.pointerId) // keep the stroke going if the pointer leaves the chart
      } catch {
        // not capturable (synthetic or already released pointer): strokes still work inside
      }
      preview(stroke)
    }
    const move = (e: PointerEvent) => {
      if (!stroke || !last) return
      const p = at(e)
      // One point every few pixels: smooth enough, light to save and to redraw.
      if (Math.hypot(p.x - last.x, p.y - last.y) < PEN_STEP_PX || stroke.length >= PEN_MAX_POINTS) return
      const point = layer.pointAt(p.x, p.y)
      if (!point) return
      stroke = [...stroke, point]
      last = p
      preview(stroke)
    }
    const up = () => {
      const done = stroke
      stroke = null
      last = null
      layer.setPreview(null)
      if (done && done.length >= 2) commitRef.current({ tool: 'pen', points: done })
    }
    // Capture phase: the chart's own handlers must not swallow these events first.
    el.addEventListener('pointerdown', down, true)
    el.addEventListener('pointermove', move, true)
    el.addEventListener('pointerup', up, true)
    el.addEventListener('pointercancel', up, true)
    return () => {
      el.removeEventListener('pointerdown', down, true)
      el.removeEventListener('pointermove', move, true)
      el.removeEventListener('pointerup', up, true)
      el.removeEventListener('pointercancel', up, true)
      if (!alive()) return
      layer.setPreview(null)
      chart.applyOptions({ handleScroll: { pressedMouseMove: true }, handleScale: { axisPressedMouseMove: true } })
    }
  }, [tool, layer, chartRef, containerRef])

  // Esc cancels the drawing in progress first. Heard before the grid, which would put the tool down.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !pendingRef.current) return
      pendingRef.current = null
      layer.setPreview(null)
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [layer])

  return { drawings, setDrawings }
}

