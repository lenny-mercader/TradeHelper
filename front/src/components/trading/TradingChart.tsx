import {
  BarSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  LineSeries,
  type LogicalRange,
  type MouseEventParams,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { formatLocal, formatPercent, trendClass } from '../../format'
import { useApi } from '../../hooks/useApi'
import { usePolling } from '../../hooks/usePolling'
import { type BarSet, isIntraday, loadBars, TIMEFRAMES } from '../../trading/bars'
import {
  type Drawing,
  DrawingLayer,
  type DrawingTool,
  newId,
  type Point,
  readDrawings,
  saveDrawings,
  TimeAxis,
  TOOL_LABEL,
  TWO_POINTS,
} from '../../trading/drawings'
import { bollinger, ema, macd, rsi, type Series, sma } from '../../trading/indicators'
import { type ChartSettings, type ChartType, type Indicators } from '../../trading/settings'
import { Status } from '../Status'
import type { DrawHub, SyncHub } from './sync'

// Pen: a new stroke point once the pointer moved this far (px), at most this many points.
const PEN_STEP_PX = 4
const PEN_MAX_POINTS = 600

type Colors = {
  text: string
  grid: string
  up: string
  down: string
  accent: string
  series: string[]
}

function readColors(): Colors {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  return {
    text: v('--muted'),
    grid: v('--grid'),
    up: v('--up'),
    down: v('--down'),
    accent: v('--accent'),
    series: [1, 2, 3, 4, 5, 7].map((i) => v(`--series-${i}`)),
  }
}

const line = (bars: BarSet['bars'], values: Series) =>
  bars.flatMap((b, i) => (values[i] === null ? [] : [{ time: b.time as UTCTimestamp, value: values[i] as number }]))

type Props = {
  symbol: string
  settings: ChartSettings
  onSettings: (patch: Partial<ChartSettings>) => void
  onRemove: () => void
  onToggleExpand: () => void
  expanded: boolean
  sync: SyncHub | null
  /** The grid's drawings hub (copies, erasing everything). */
  drawHub: DrawHub
  /** "Draw on all charts": new drawings are copied to the other charts at the same place. */
  drawAll: boolean
}

/** One stock in the trading grid: candlesticks, volume, indicators and drawings. */
export function TradingChart({
  symbol,
  settings,
  onSettings,
  onRemove,
  onToggleExpand,
  expanded,
  sync,
  drawHub,
  drawAll,
}: Props) {
  const tf = settings.timeframe
  // Today's bars follow the session: refetched every 2 minutes (the server caches as long).
  const tick = usePolling(120_000, tf === '1D')
  const data = useApi(`${symbol}:${tf}:${tf === '1D' ? tick : 0}`, () => loadBars(symbol, tf), {
    keepPrevious: true,
  })
  const set = data.data && data.data.symbol === symbol && data.data.timeframe === tf ? data.data : null

  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const mainRef = useRef<ISeriesApi<SeriesType> | null>(null)
  const extraRef = useRef<ISeriesApi<SeriesType>[]>([])
  const colors = useMemo(() => readColors(), [])
  const layer = useMemo(
    () =>
      new DrawingLayer({
        line: colors.accent,
        fill: 'rgba(120, 150, 255, 0.12)',
        text: colors.text,
        fib: colors.series,
      }),
    [colors],
  )
  const axisRef = useRef(new TimeAxis([]))

  const [drawings, setDrawings] = useState<Drawing[]>(() => readDrawings(symbol))
  const drawingsRef = useRef(drawings)
  const [tool, setTool] = useState<DrawingTool | 'eraser' | null>(null)
  const pendingRef = useRef<Point | null>(null)
  // Saves a new drawing (and copies it with "draw on all"); set by the tools effect below.
  const commitRef = useRef<(d: Omit<Drawing, 'id' | 'group'>) => void>(() => {})
  const [hover, setHover] = useState<{ close: number; change: number | null } | null>(null)

  // Chart instance: created once, removed on unmount.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: colors.text,
        fontFamily: 'system-ui, sans-serif',
        panes: { separatorColor: colors.grid },
      },
      grid: { vertLines: { color: colors.grid }, horzLines: { color: colors.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: colors.grid },
      // Resizing (grid layout, expand, full screen) keeps the same period on screen, stretched.
      timeScale: { borderColor: colors.grid, rightOffset: 4, lockVisibleTimeRangeOnResize: true },
    })
    chartRef.current = chart
    return () => {
      chart.remove()
      chartRef.current = null
      mainRef.current = null
      extraRef.current = []
    }
  }, [colors])

  // Series and indicators: rebuilt when the data or the settings change, keeping the zoom.
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !set) return
    const sameData = axisRef.current && mainRef.current
    const range: LogicalRange | null = sameData ? chart.timeScale().getVisibleLogicalRange() : null

    if (mainRef.current) {
      mainRef.current.detachPrimitive(layer)
      chart.removeSeries(mainRef.current)
    }
    for (const s of extraRef.current) chart.removeSeries(s)
    extraRef.current = []
    for (let i = chart.panes().length - 1; i > 0; i--) chart.removePane(i)

    const bars = set.bars
    const ind = settings.indicators
    const closes = bars.map((b) => b.close)
    const ohlc = bars.map((b) => ({ ...b, time: b.time as UTCTimestamp }))
    const priceFormat = { type: 'price' as const, precision: closes.some((c) => c < 10) ? 3 : 2, minMove: 0.001 }

    let main: ISeriesApi<SeriesType>
    if (settings.type === 'line') {
      main = chart.addSeries(LineSeries, { color: colors.accent, lineWidth: 2, priceFormat })
      main.setData(ohlc.map((b) => ({ time: b.time, value: b.close })))
    } else {
      const style = {
        upColor: colors.up,
        downColor: colors.down,
        wickUpColor: colors.up,
        wickDownColor: colors.down,
        borderVisible: false,
        priceFormat,
      }
      main = chart.addSeries(settings.type === 'bars' ? BarSeries : CandlestickSeries, style)
      main.setData(ohlc)
    }
    mainRef.current = main
    const extra: ISeriesApi<SeriesType>[] = []
    const add = <T extends ISeriesApi<SeriesType>>(s: T) => (extra.push(s), s)

    if (ind.volume) {
      const vol = add(
        chart.addSeries(HistogramSeries, {
          priceScaleId: 'volume',
          priceFormat: { type: 'volume' },
          lastValueVisible: false,
          priceLineVisible: false,
        }),
      )
      vol.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } })
      vol.setData(
        ohlc.map((b) => ({
          time: b.time,
          value: b.volume,
          color: b.close >= b.open ? `${colors.up}66` : `${colors.down}66`,
        })),
      )
    }
    const overlay = (values: Series, color: string, title: string) => {
      const s = add(
        chart.addSeries(LineSeries, {
          color,
          lineWidth: 1,
          title,
          lastValueVisible: false,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
        }),
      )
      s.setData(line(bars, values))
    }
    if (ind.sma.on) overlay(sma(closes, ind.sma.period), colors.series[1], `MM${ind.sma.period}`)
    if (ind.ema.on) overlay(ema(closes, ind.ema.period), colors.series[3], `MME${ind.ema.period}`)
    if (ind.bollinger.on) {
      const b = bollinger(closes, ind.bollinger.period, ind.bollinger.mult)
      overlay(b.upper, colors.series[4], 'BB+')
      overlay(b.middle, colors.series[4], `BB${ind.bollinger.period}`)
      overlay(b.lower, colors.series[4], 'BB−')
    }

    let pane = 1
    if (ind.rsi.on) {
      const s = add(chart.addSeries(LineSeries, { color: colors.series[5], lineWidth: 1, title: `RSI ${ind.rsi.period}` }, pane))
      s.setData(line(bars, rsi(closes, ind.rsi.period)))
      s.createPriceLine({ price: 70, color: colors.grid, lineStyle: 2, axisLabelVisible: false, title: '' })
      s.createPriceLine({ price: 30, color: colors.grid, lineStyle: 2, axisLabelVisible: false, title: '' })
      pane++
    }
    if (ind.macd.on) {
      const m = macd(closes, ind.macd.fast, ind.macd.slow, ind.macd.signal)
      const hist = add(chart.addSeries(HistogramSeries, { title: '', priceLineVisible: false, lastValueVisible: false }, pane))
      hist.setData(
        bars.flatMap((b, i) =>
          m.histogram[i] === null
            ? []
            : [{ time: b.time as UTCTimestamp, value: m.histogram[i] as number, color: (m.histogram[i] as number) >= 0 ? `${colors.up}99` : `${colors.down}99` }],
        ),
      )
      add(chart.addSeries(LineSeries, { color: colors.series[0], lineWidth: 1, title: 'MACD' }, pane)).setData(line(bars, m.macd))
      add(chart.addSeries(LineSeries, { color: colors.series[1], lineWidth: 1, title: 'Signal' }, pane)).setData(line(bars, m.signal))
    }
    // Price pane 3x the height of each indicator pane (RSI, MACD).
    chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 3 : 1))
    extraRef.current = extra

    chart.timeScale().applyOptions({ timeVisible: isIntraday(tf), secondsVisible: false })
    axisRef.current = new TimeAxis(bars)
    layer.setAxis(axisRef.current)
    main.attachPrimitive(layer)
    if (range && sameData) chart.timeScale().setVisibleLogicalRange(range)
    else chart.timeScale().fitContent()
  }, [set, settings.type, settings.indicators, colors, layer, tf])

  // New data (another time frame, a refresh): show it whole.
  useEffect(() => {
    if (set) chartRef.current?.timeScale().fitContent()
  }, [set])

  // Drawings: rendered by the layer, saved per stock in this browser.
  useEffect(() => {
    layer.setDrawings(drawings)
    drawingsRef.current = drawings
    saveDrawings(symbol, drawings)
  }, [drawings, layer, symbol])

  // Drawing tools and the price shown under the pointer.
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    layer.setErasing(tool === 'eraser')
    const commit = (d: Omit<Drawing, 'id' | 'group'>) => {
      const id = newId()
      const drawing: Drawing = { ...d, id, group: drawAll ? id : undefined }
      setDrawings((ds) => [...ds, drawing])
      if (drawAll) drawHub.broadcast(symbol, drawing)
    }
    commitRef.current = commit
    const click = (param: MouseEventParams<Time>) => {
      if (!tool || !param.point) return
      if (tool === 'pen') return // drawn with the pointer, see the pen effect
      const { x, y } = param.point
      if (tool === 'eraser') {
        const id = layer.hit(x, y)
        if (!id) return
        // With "draw on all", its copies on the other charts go too.
        const group = drawingsRef.current.find((d) => d.id === id)?.group
        if (drawAll && group) drawHub.removeGroup(symbol, group)
        setDrawings((ds) => ds.filter((d) => d.id !== id))
        return
      }
      const point = layer.pointAt(x, y)
      if (!point) return
      if (!TWO_POINTS.includes(tool)) {
        const text = tool === 'text' ? window.prompt('Texte à afficher sur le graphique :')?.trim() : undefined
        if (tool === 'text' && !text) return
        commit({ tool, points: [point], text })
        return
      }
      const first = pendingRef.current
      if (!first) {
        pendingRef.current = point
        layer.setPreview({ id: 'preview', tool, points: [point, point] })
        return
      }
      pendingRef.current = null
      layer.setPreview(null)
      commit({ tool, points: [first, point] })
    }
    const move = (param: MouseEventParams<Time>) => {
      const first = pendingRef.current
      if (first && tool && tool !== 'eraser' && param.point) {
        const point = layer.pointAt(param.point.x, param.point.y)
        if (point) layer.setPreview({ id: 'preview', tool, points: [first, point] })
      }
      const bars = set?.bars
      if (!bars?.length) return
      if (param.time === undefined) {
        setHover(null)
      } else {
        const i = axisRef.current.barIndexAt(param.time as number)
        const prev = i > 0 ? bars[i - 1].close : null
        setHover({ close: bars[i].close, change: prev ? (bars[i].close / prev - 1) * 100 : null })
      }
      if (param.sourceEvent) sync?.crosshair(symbol, param.time === undefined ? null : (param.time as number))
    }
    chart.subscribeClick(click)
    chart.subscribeCrosshairMove(move)
    return () => {
      chart.unsubscribeClick(click)
      chart.unsubscribeCrosshairMove(move)
    }
  }, [tool, layer, set, sync, drawHub, drawAll, symbol])

  // Pen: freehand strokes while the button is held. Dragging no longer pans the chart meanwhile.
  useEffect(() => {
    const el = containerRef.current
    const chart = chartRef.current
    if (tool !== 'pen' || !el || !chart) return
    chart.applyOptions({ handleScroll: { pressedMouseMove: false }, handleScale: { axisPressedMouseMove: false } })
    let stroke: Point[] | null = null
    let last: { x: number; y: number } | null = null
    const at = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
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
      layer.setPreview({ id: 'preview', tool: 'pen', points: stroke })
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
      layer.setPreview({ id: 'preview', tool: 'pen', points: stroke })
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
      layer.setPreview(null)
      chart.applyOptions({ handleScroll: { pressedMouseMove: true }, handleScale: { axisPressedMouseMove: true } })
    }
  }, [tool, layer])

  // Esc cancels the drawing in progress, then the tool.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (pendingRef.current) {
        pendingRef.current = null
        layer.setPreview(null)
      } else {
        setTool(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [layer])

  // The grid's drawings hub: copies from the other charts ("draw on all"), erase everything.
  useEffect(() => {
    if (!set?.bars.length) return
    return drawHub.register(symbol, {
      toFraction: (p) => layer.toFraction(p),
      fromFraction: (f) => layer.fromFraction(f),
      add: (d) => setDrawings((ds) => [...ds, d]),
      removeGroup: (group) => setDrawings((ds) => ds.filter((d) => d.group !== group)),
      clear: () => setDrawings([]),
    })
  }, [drawHub, layer, set, symbol])

  // Synchronized grid: share the visible period and the crosshair with the other charts.
  useEffect(() => {
    const chart = chartRef.current
    if (!sync || !chart || !set) return
    const unregister = sync.register(symbol, {
      chart,
      series: () => mainRef.current,
      bars: () => set.bars,
      axis: () => axisRef.current,
    })
    const onRange = () => {
      const r = chart.timeScale().getVisibleRange()
      if (r) sync.range(symbol, { from: r.from as number, to: r.to as number })
    }
    chart.timeScale().subscribeVisibleTimeRangeChange(onRange)
    return () => {
      chart.timeScale().unsubscribeVisibleTimeRangeChange(onRange)
      unregister()
    }
  }, [sync, set, symbol])

  function pickTool(next: DrawingTool | 'eraser') {
    pendingRef.current = null
    layer.setPreview(null)
    setTool(tool === next ? null : next)
  }

  const bars = set?.bars ?? []
  const last = bars[bars.length - 1]
  const first = bars[0]
  const shown = hover ?? (last ? { close: last.close, change: null } : null)
  const periodChange = last && first ? (last.close / first.open - 1) * 100 : null

  return (
    <article className={`trading-chart${tool ? ' drawing' : ''}`}>
      <header className="trading-chart-head">
        <div className="trading-chart-title">
          <Link to={`/stock/${encodeURIComponent(symbol)}`}>
            <strong>{symbol}</strong>
          </Link>
          {shown && (
            <span>
              {formatLocal(shown.close, set?.currency)}
              {hover?.change != null && (
                <span className={`small ${trendClass(hover.change)}`}> {formatPercent(hover.change)}</span>
              )}
            </span>
          )}
          {!hover && periodChange != null && (
            <span className={`small ${trendClass(periodChange)}`}>{formatPercent(periodChange)} sur la période</span>
          )}
        </div>
        <div className="trading-chart-actions">
          <button type="button" className="icon-button" title={expanded ? 'Réduire' : 'Agrandir'} onClick={onToggleExpand}>
            {expanded ? '⤡' : '⤢'}
          </button>
          <button type="button" className="icon-button" title="Retirer ce graphique" onClick={onRemove}>
            ×
          </button>
        </div>
      </header>

      <div className="trading-toolbar">
        <div className="segmented" role="group" aria-label="Unité de temps">
          {TIMEFRAMES.map((t) => (
            <button
              key={t.id}
              type="button"
              title={t.title}
              aria-pressed={t.id === tf}
              onClick={() => onSettings({ timeframe: t.id })}
            >
              {t.label}
            </button>
          ))}
        </div>
        <select
          value={settings.type}
          onChange={(e) => onSettings({ type: e.target.value as ChartType })}
          aria-label="Type de graphique"
        >
          <option value="candles">Chandeliers</option>
          <option value="bars">Barres</option>
          <option value="line">Ligne</option>
        </select>
        <IndicatorMenu value={settings.indicators} onChange={(indicators) => onSettings({ indicators })} />
        <div className="segmented draw-tools" role="group" aria-label="Outils de dessin">
          {(['pen', 'trend', 'hline', 'rect', 'fib', 'text'] as DrawingTool[]).map((t) => (
            <button key={t} type="button" title={TOOL_LABEL[t]} aria-pressed={tool === t} onClick={() => pickTool(t)}>
              {TOOL_ICON[t]}
            </button>
          ))}
          <button type="button" title="Gomme : cliquer sur un dessin pour l’effacer" aria-pressed={tool === 'eraser'} onClick={() => pickTool('eraser')}>
            ⌫
          </button>
          <button
            type="button"
            title="Effacer tous les dessins de cette action"
            disabled={drawings.length === 0}
            onClick={() => window.confirm(`Effacer les ${drawings.length} dessin(s) de ${symbol} ?`) && setDrawings([])}
          >
            🗑
          </button>
        </div>
      </div>
      {tool && (
        <p className="muted small trading-hint">
          {tool === 'eraser'
            ? 'Clique sur un dessin pour l’effacer.'
            : tool === 'pen'
              ? `${TOOL_LABEL[tool]} : maintiens le clic et dessine (le graphique ne se déplace plus à la souris tant que le crayon est actif).`
              : TWO_POINTS.includes(tool)
              ? `${TOOL_LABEL[tool]} : clique sur le point de départ, puis sur le point d’arrivée.`
              : `${TOOL_LABEL[tool]} : clique à l’endroit voulu.`}{' '}
          Échap pour annuler.
        </p>
      )}

      <div className="trading-chart-body">
        <div ref={containerRef} className="trading-chart-canvas" />
        {!set && (
          <div className="trading-chart-overlay">
            <Status loading={data.loading} error={data.error} loadingText="Chargement…" />
          </div>
        )}
      </div>
    </article>
  )
}

const TOOL_ICON: Record<DrawingTool, string> = {
  trend: '╱',
  hline: '―',
  rect: '▭',
  fib: 'Fib',
  text: 'T',
  pen: '✎',
}

function NumberField({
  label,
  value,
  onChange,
  min = 1,
  max = 400,
  step = 1,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
}) {
  return (
    <label className="indicator-param">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value)
          if (Number.isFinite(v) && v >= min && v <= max) onChange(v)
        }}
      />
    </label>
  )
}

function IndicatorMenu({ value, onChange }: { value: Indicators; onChange: (v: Indicators) => void }) {
  const count = [value.sma.on, value.ema.on, value.bollinger.on, value.rsi.on, value.macd.on].filter(Boolean).length
  const set = <K extends keyof Indicators>(key: K, patch: Partial<Indicators[K]> | boolean) =>
    onChange({
      ...value,
      [key]: typeof patch === 'boolean' ? patch : { ...(value[key] as object), ...patch },
    })

  return (
    <details className="indicator-menu">
      <summary>Indicateurs{count ? ` (${count})` : ''}</summary>
      <div className="indicator-panel">
        <label className="indicator-row">
          <input type="checkbox" checked={value.volume} onChange={(e) => set('volume', e.target.checked)} />
          Volumes
        </label>
        <div className="indicator-row">
          <label>
            <input type="checkbox" checked={value.sma.on} onChange={(e) => set('sma', { on: e.target.checked })} />
            Moyenne mobile simple
          </label>
          <NumberField label="Période" value={value.sma.period} onChange={(period) => set('sma', { period })} />
        </div>
        <div className="indicator-row">
          <label>
            <input type="checkbox" checked={value.ema.on} onChange={(e) => set('ema', { on: e.target.checked })} />
            Moyenne mobile exponentielle
          </label>
          <NumberField label="Période" value={value.ema.period} onChange={(period) => set('ema', { period })} />
        </div>
        <div className="indicator-row">
          <label>
            <input type="checkbox" checked={value.bollinger.on} onChange={(e) => set('bollinger', { on: e.target.checked })} />
            Bandes de Bollinger
          </label>
          <NumberField label="Période" value={value.bollinger.period} onChange={(period) => set('bollinger', { period })} />
          <NumberField label="Écarts" value={value.bollinger.mult} min={0.5} max={5} step={0.5} onChange={(mult) => set('bollinger', { mult })} />
        </div>
        <div className="indicator-row">
          <label>
            <input type="checkbox" checked={value.rsi.on} onChange={(e) => set('rsi', { on: e.target.checked })} />
            RSI
          </label>
          <NumberField label="Période" value={value.rsi.period} onChange={(period) => set('rsi', { period })} />
        </div>
        <div className="indicator-row">
          <label>
            <input type="checkbox" checked={value.macd.on} onChange={(e) => set('macd', { on: e.target.checked })} />
            MACD
          </label>
          <NumberField label="Rapide" value={value.macd.fast} onChange={(fast) => set('macd', { fast })} />
          <NumberField label="Lente" value={value.macd.slow} onChange={(slow) => set('macd', { slow })} />
          <NumberField label="Signal" value={value.macd.signal} onChange={(signal) => set('macd', { signal })} />
        </div>
      </div>
    </details>
  )
}
