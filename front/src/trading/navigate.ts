import type { IChartApi } from 'lightweight-charts'

/** What is on screen, in bars: 0 is the middle of the first one. */
export type View = { from: number; to: number }

/** Never fewer bars than this on screen. */
const CLOSEST = 5
/** A wheel gesture that began on the page goes on scrolling it, until a pause this long (ms). */
const PAUSE = 250
/** Older bars are asked for when fewer than this are left before the screen. */
const NEAR_START = 5
/** Room before the first and after the last point of a line, one bar at most (px): half a date label. */
const EDGE = 14
/** Older bars that take longer than this (ms) no longer finish the move that asked for them. */
const WAIT = 15_000

/** The furthest one can go: every bar, and the margin the starting view leaves after the last. */
const bounds = (home: View): View => ({
  from: home.from < 1 ? home.from : -0.5, // below 1: the starting view already shows the first bar
  to: home.to,
})

/** The starting view of a line: edge to edge, however few the points. */
export function lineView(start: number, length: number, width: number): View {
  const steps = length - start - 1
  const margin = steps < 1 ? 1 : Math.min(1, (EDGE * steps) / ((width || 600) - 2 * EDGE))
  // The library shows half a bar more on each side than the range it is given.
  return { from: start + 0.5 - margin, to: length - 1.5 + margin }
}

function within(view: View, limit: View): View {
  const width = view.to - view.from
  if (width >= limit.to - limit.from) return { ...limit }
  if (view.from < limit.from) return { from: limit.from, to: limit.from + width }
  if (view.to > limit.to) return { from: limit.to - width, to: limit.to }
  return view
}

/** `factor` above 1 shows more bars, below 1 fewer; the bar at `at` (0 left, 1 right) stays put. */
export function zoomed(view: View, factor: number, at: number, home: View): View {
  const limit = bounds(home)
  const width = view.to - view.from
  const next = Math.max(Math.min(CLOSEST, width), Math.min(width * factor, limit.to - limit.from))
  const from = view.from + (width - next) * at
  return within({ from, to: from + next }, limit)
}

/** Moved by a share of the screen, to the past (negative) or the present. */
export function panned(view: View, share: number, home: View): View {
  const step = (view.to - view.from) * share
  return within({ from: view.from + step, to: view.to + step }, bounds(home))
}

export const sameView = (a: View, b: View) => {
  const slack = Math.max(0.6, (b.to - b.from) * 0.004)
  return Math.abs(a.from - b.from) < slack && Math.abs(a.to - b.to) < slack
}

export type Navigation = {
  zoom: (factor: number) => void
  pan: (share: number) => void
  /** Back to the starting view, price axis included. */
  reset: () => void
  /** After new bars: the starting view again, unless the visitor moved. */
  settle: () => void
  moved: () => boolean
  /** On the starting view, as of now. */
  atHome: () => boolean
  /** The view is moved from elsewhere (synchronized charts): kept from now on. */
  follow: () => void
  dispose: () => void
}

type Options = {
  /** The view the chart opens on. */
  home: () => View
  length: () => number
  /** Whether bars older than the first one can still be loaded, and the way to ask for them. */
  more: () => boolean
  onMore: () => void
  onMoved: (moved: boolean) => void
  onReset?: () => void
  /** A drawing tool is in hand: clicks and drags are its own. */
  busy?: () => boolean
}

/** Options every chart of the site shares: drag, pinch, stretch the axes; the wheel is ours. */
export const GESTURES = {
  handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
  handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true, axisDoubleClickReset: true },
}
/** Years of daily or hourly bars fit on a phone (half a pixel each at least, by default). */
export const TIME_SCALE = { minBarSpacing: 0.01, enableConflation: true, lockVisibleTimeRangeOnResize: true }

let pageWheelAt = -Infinity
let watching = 0
const onPageWheel = (e: WheelEvent) => {
  if (!(e.target instanceof Element && e.target.closest('[data-chart-nav]'))) pageWheelAt = e.timeStamp
}

/**
 * Moving through a chart: wheel or pinch to zoom, drag to go back in time, the keyboard, a double
 * click to come back. Shared by every chart, so they all answer the same way.
 */
export function navigate(chart: IChartApi, el: HTMLElement, options: Options): Navigation {
  const scale = chart.timeScale()
  let touched = false
  let moved = false
  let zoomedAt = -Infinity
  let frame = 0
  /** Asked for, on screen at the next frame: several wheel steps in one frame add up. */
  let target: View | null = null
  /** A move stopped by the first bar loaded: done once the older ones are there. */
  let waiting: { move: () => void; length: number; until: number } | null = null

  const view = (): View | null => target ?? scale.getVisibleLogicalRange()
  const show = (v: View) => {
    scale.setVisibleLogicalRange(v)
    target = v
    requestAnimationFrame(() => {
      if (target === v) target = null
    })
  }
  const setMoved = (next: boolean) => {
    if (next === moved) return
    moved = next
    options.onMoved(next)
  }
  const askMore = () => options.more() && options.onMore()
  const later = (move: () => void) => {
    waiting = options.more() ? { move, length: options.length(), until: performance.now() + WAIT } : null
  }
  const freePrices = () => chart.panes().length > 0 && !chart.priceScale('right').options().autoScale

  const check = () => {
    const v = scale.getVisibleLogicalRange()
    // At a fixed edge the chart already aligns its first label inside the canvas.
    const { barSpacing, fixLeftEdge } = scale.options()
    el.toggleAttribute('data-fade', barSpacing < EDGE && !(fixLeftEdge && v && v.from <= 0.5))
    if (!v || !touched || !options.length()) return
    setMoved(freePrices() || !sameView(v, options.home()))
    if (v.from < NEAR_START && moved) askMore()
  }

  /** False when there is nothing left to show. */
  function zoomAt(factor: number, at: number): boolean {
    const v = view()
    if (!v || !options.length()) return false
    touched = true
    waiting = null
    const next = zoomed(v, factor, at, options.home())
    if (factor > 1 && next.from < NEAR_START) askMore()
    if (next.to - next.from < (v.to - v.from) * factor * 0.99) later(() => zoomAt(factor, at))
    if (Math.abs(next.from - v.from) < 1e-3 && Math.abs(next.to - v.to) < 1e-3) return factor > 1 && options.more()
    show(next)
    setMoved(freePrices() || !sameView(next, options.home()))
    return true
  }
  function panBy(share: number) {
    const v = view()
    if (!v || !options.length()) return
    touched = true
    waiting = null
    const next = panned(v, share, options.home())
    if (share < 0 && next.from < NEAR_START) askMore()
    if (share < 0 && next.from > v.from + (v.to - v.from) * share * 0.99) later(() => panBy(share))
    show(next)
    setMoved(freePrices() || !sameView(next, options.home()))
  }
  function goHome() {
    if (!options.length()) return
    chart.priceScale('right').applyOptions({ autoScale: true })
    show(options.home())
  }
  function reset() {
    touched = false
    waiting = null
    setMoved(false)
    goHome()
    options.onReset?.()
  }

  function onWheel(e: WheelEvent) {
    if (!options.length()) return
    // The page was scrolling when the chart came under the pointer: let it go on.
    if (!e.ctrlKey && e.timeStamp - pageWheelAt < PAUSE) {
      pageWheelAt = e.timeStamp
      return
    }
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
    const sideways = e.shiftKey ? e.deltaX || e.deltaY : Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0
    const box = el.getBoundingClientRect()
    if (sideways) {
      e.preventDefault()
      panBy((sideways * unit) / box.width)
      return
    }
    const width = scale.width() || box.width
    const at = Math.min(1, Math.max(0, (e.clientX - box.left) / width))
    // ctrlKey: a pinch on a trackpad, in much smaller steps.
    const amount = Math.max(-240, Math.min(240, e.deltaY * unit)) * (e.ctrlKey ? 0.01 : 0.0015)
    const done = zoomAt(Math.exp(amount), at)
    if (done) zoomedAt = e.timeStamp
    // Everything is on screen: the wheel goes back to the page, after a pause.
    if (done || e.ctrlKey || e.timeStamp - zoomedAt < PAUSE) {
      if (!done) zoomedAt = e.timeStamp
      e.preventDefault()
    } else pageWheelAt = e.timeStamp
  }
  function onKey(e: KeyboardEvent) {
    if (e.target !== el || e.ctrlKey || e.metaKey || e.altKey) return
    const act = {
      ArrowLeft: () => panBy(-0.15),
      ArrowRight: () => panBy(0.15),
      '+': () => zoomAt(0.75, 0.5),
      '=': () => zoomAt(0.75, 0.5),
      '-': () => zoomAt(1 / 0.75, 0.5),
      '0': reset,
      Home: reset,
    }[e.key]
    if (!act) return
    e.preventDefault()
    act()
  }
  // A fixed left edge cannot move until older data arrives. Remember the initial
  // swipe so it can use the same deferred pan as the keyboard and trackpad.
  let edgeDrag: PointerEvent | null = null
  const onPointerDown = (event: PointerEvent | TouchEvent) => {
    waiting = null
    if (options.busy?.()) return
    touched = true
    if ('pointerId' in event) {
      edgeDrag = event.isPrimary && event.button === 0 && scale.options().fixLeftEdge && options.more()
        && (view()?.from ?? Infinity) <= 0.5 && event.clientX - el.getBoundingClientRect().left < scale.width()
        ? event : null
    }
  }
  const onDoubleClick = () => {
    if (!options.busy?.()) reset()
  }
  // Stretching the price axis moves no bar: looked at once the button is up.
  const onPointerUp = (event: PointerEvent) => {
    if (edgeDrag && event.pointerId === edgeDrag.pointerId) {
      const dx = event.clientX - edgeDrag.clientX
      const dy = event.clientY - edgeDrag.clientY
      edgeDrag = null
      if (dx > Math.max(12, Math.abs(dy)) && scale.width() > 0) panBy(-dx / scale.width())
    }
    requestAnimationFrame(check)
  }

  if (!watching++) window.addEventListener('wheel', onPageWheel, { capture: true, passive: true })
  el.setAttribute('data-chart-nav', '')
  el.addEventListener('wheel', onWheel, { passive: false })
  el.addEventListener('keydown', onKey)
  el.addEventListener('pointerdown', onPointerDown)
  el.addEventListener('touchstart', onPointerDown, { passive: true })
  el.addEventListener('dblclick', onDoubleClick)
  window.addEventListener('pointerup', onPointerUp)
  scale.subscribeVisibleLogicalRangeChange(check)

  // The chart takes its new width a frame later; the starting view must fill it.
  const settle = () => {
    cancelAnimationFrame(frame)
    if (!moved) goHome()
    const move = waiting && options.length() > waiting.length && !options.more() ? waiting : null
    if (moved && !move) return
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (!moved) goHome()
        if (!move || move !== waiting) return
        waiting = null
        if (performance.now() < move.until) move.move()
      })
    })
  }
  const size = new ResizeObserver(settle)
  size.observe(el)

  return {
    zoom: (factor) => void zoomAt(factor, 0.5),
    pan: panBy,
    reset,
    settle,
    moved: () => moved,
    atHome: () => {
      const v = view()
      return !touched || !v || (!freePrices() && sameView(v, options.home()))
    },
    follow: () => {
      touched = true
    },
    dispose: () => {
      cancelAnimationFrame(frame)
      size.disconnect()
      scale.unsubscribeVisibleLogicalRangeChange(check)
      if (!--watching) window.removeEventListener('wheel', onPageWheel, { capture: true })
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('keydown', onKey)
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('touchstart', onPointerDown)
      el.removeEventListener('dblclick', onDoubleClick)
      window.removeEventListener('pointerup', onPointerUp)
    },
  }
}
