import {
  AreaSeries,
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
  PriceScaleMode,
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
import { DrawingLayer, TimeAxis } from '../../trading/drawings'
import { atr, bollinger, ema, heikinAshi, macd, rsi, type Series, sma, vwap } from '../../trading/indicators'
import { type ChartScale, type ChartSettings, type ChartType, type Indicators } from '../../trading/settings'
import { Status } from '../Status'
import type { DrawHub, SyncHub } from './sync'
import { useT } from '../../i18n/context'
import { DrawingHint, DrawingToolbar } from './DrawingToolbar'
import { useDrawingTools } from './useDrawingTools'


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
  /** Color of new drawings (null: the default colors). */
  drawColor: string | null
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
  drawColor,
}: Props) {
  const t = useT()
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
      new DrawingLayer(
        {
          line: colors.accent,
          fill: 'rgba(120, 150, 255, 0.12)',
          text: colors.text,
          fib: colors.series,
          up: colors.up,
          down: colors.down,
        },
        { barsLabel: t.draw.bars },
      ),
    [colors, t],
  )
  const axisRef = useRef(new TimeAxis([]))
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

  // Drawing tools (after the chart is created: their effects need it). With "draw on all", each
  // new drawing is copied to the other charts, and erasing it erases its copies.
  const { drawings, setDrawings, tool, pickTool } = useDrawingTools({
    chartRef,
    containerRef,
    layer,
    storageKey: symbol,
    color: drawColor,
    grouped: drawAll,
    onCreate: (d) => {
      if (drawAll) drawHub.broadcast(symbol, d)
    },
    onErase: (d) => {
      if (drawAll && d.group) drawHub.removeGroup(symbol, d.group)
    },
  })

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
    } else if (settings.type === 'area') {
      main = chart.addSeries(AreaSeries, {
        lineColor: colors.accent,
        // The theme's accent is a #rrggbb colour: an alpha suffix fades it (the canvas has no color-mix).
        topColor: /^#[0-9a-f]{6}$/i.test(colors.accent) ? `${colors.accent}59` : colors.accent,
        bottomColor: /^#[0-9a-f]{6}$/i.test(colors.accent) ? `${colors.accent}00` : 'transparent',
        lineWidth: 2,
        priceFormat,
      })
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
      main.setData(settings.type === 'heikin' ? heikinAshi(ohlc) : ohlc)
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
    // Only with volumes (none on some indices): VWAP of each day intraday, of the whole chart daily.
    if (ind.vwap && bars.some((b) => b.volume > 0)) overlay(vwap(bars, isIntraday(tf)), colors.series[2], 'VWAP')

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
      pane++
    }
    if (ind.atr.on) {
      add(chart.addSeries(LineSeries, { color: colors.series[2], lineWidth: 1, title: `ATR ${ind.atr.period}` }, pane)).setData(
        line(bars, atr(bars, ind.atr.period)),
      )
    }
    // Price pane 3x the height of each indicator pane (RSI, MACD, ATR).
    chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 3 : 1))
    extraRef.current = extra

    chart.timeScale().applyOptions({ timeVisible: isIntraday(tf), secondsVisible: false })
    axisRef.current = new TimeAxis(bars)
    layer.setAxis(axisRef.current)
    main.attachPrimitive(layer)
    if (range && sameData) chart.timeScale().setVisibleLogicalRange(range)
    else chart.timeScale().fitContent()
  }, [set, settings.type, settings.indicators, colors, layer, tf])

  // Price axis of the main pane: plain, logarithmic or % from the first visible bar.
  const scale: ChartScale = settings.scale ?? 'normal'
  useEffect(() => {
    const mode = { normal: PriceScaleMode.Normal, log: PriceScaleMode.Logarithmic, percent: PriceScaleMode.Percentage }[
      scale
    ]
    const chart = chartRef.current
    if (!chart) return
    // Only the price pane: RSI, MACD and ATR keep their own values (rebuilt panes can inherit the mode).
    chart.panes().forEach((_, i) =>
      chart.priceScale('right', i).applyOptions({ mode: i === 0 ? mode : PriceScaleMode.Normal }),
    )
  }, [scale, set, settings.type, settings.indicators])

  // New data (another time frame, a refresh): show it whole.
  useEffect(() => {
    if (set) chartRef.current?.timeScale().fitContent()
  }, [set])

  // Price under the pointer, and the crosshair shared with the other charts when synchronized.
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const move = (param: MouseEventParams<Time>) => {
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
    chart.subscribeCrosshairMove(move)
    return () => chart.unsubscribeCrosshairMove(move)
  }, [set, sync, symbol])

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
  }, [drawHub, layer, set, symbol, setDrawings])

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
            <span className={`small ${trendClass(periodChange)}`}>{t.chart.periodChange(formatPercent(periodChange))}</span>
          )}
        </div>
        <div className="trading-chart-actions">
          <button type="button" className="icon-button" title={expanded ? t.chart.shrink : t.chart.expand} onClick={onToggleExpand}>
            {expanded ? '⤡' : '⤢'}
          </button>
          <button type="button" className="icon-button" title={t.chart.removeChart} onClick={onRemove}>
            ×
          </button>
        </div>
      </header>

      <div className="trading-toolbar">
        <div className="segmented" role="group" aria-label={t.chart.timeframe}>
          {TIMEFRAMES.map((id) => (
            <button
              key={id}
              type="button"
              title={t.ranges.candles[id]}
              aria-pressed={id === tf}
              onClick={() => onSettings({ timeframe: id })}
            >
              {t.ranges.short[id]}
            </button>
          ))}
        </div>
        <select
          value={settings.type}
          onChange={(e) => onSettings({ type: e.target.value as ChartType })}
          aria-label={t.chart.chartType}
        >
          <option value="candles">{t.chart.candles}</option>
          <option value="heikin">{t.chart.heikin}</option>
          <option value="bars">{t.chart.bars}</option>
          <option value="line">{t.chart.line}</option>
          <option value="area">{t.chart.area}</option>
        </select>
        <select
          value={scale}
          onChange={(e) => onSettings({ scale: e.target.value as ChartScale })}
          aria-label={t.chart.scale}
          title={t.chart.scaleHint}
        >
          <option value="normal">{t.chart.scaleNormal}</option>
          <option value="log">{t.chart.scaleLog}</option>
          <option value="percent">{t.chart.scalePercent}</option>
        </select>
        <IndicatorMenu value={settings.indicators} onChange={(indicators) => onSettings({ indicators })} />
        <DrawingToolbar
          tool={tool}
          onPick={pickTool}
          count={drawings.length}
          onClear={() => setDrawings([])}
          clearLabel={t.chart.clearOf(symbol)}
        />
      </div>
      <DrawingHint tool={tool} />

      <div className="trading-chart-body">
        <div ref={containerRef} className="trading-chart-canvas" />
        {!set && (
          <div className="trading-chart-overlay">
            <Status loading={data.loading} error={data.error} loadingText={t.chart.loading} />
          </div>
        )}
      </div>
    </article>
  )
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
  const t = useT()
  const count = [value.sma.on, value.ema.on, value.bollinger.on, value.vwap, value.rsi.on, value.macd.on, value.atr.on].filter(Boolean).length
  const set = <K extends keyof Indicators>(key: K, patch: Partial<Indicators[K]> | boolean) =>
    onChange({
      ...value,
      [key]: typeof patch === 'boolean' ? patch : { ...(value[key] as object), ...patch },
    })

  return (
    <details className="indicator-menu">
      <summary>{t.chart.indicators}{count ? ` (${count})` : ''}</summary>
      <div className="indicator-panel">
        <label className="indicator-row">
          <input type="checkbox" checked={value.volume} onChange={(e) => set('volume', e.target.checked)} />
          {t.chart.volume}
        </label>
        <div className="indicator-row">
          <label>
            <input type="checkbox" checked={value.sma.on} onChange={(e) => set('sma', { on: e.target.checked })} />
            {t.chart.sma}
          </label>
          <NumberField label={t.chart.period} value={value.sma.period} onChange={(period) => set('sma', { period })} />
        </div>
        <div className="indicator-row">
          <label>
            <input type="checkbox" checked={value.ema.on} onChange={(e) => set('ema', { on: e.target.checked })} />
            {t.chart.ema}
          </label>
          <NumberField label={t.chart.period} value={value.ema.period} onChange={(period) => set('ema', { period })} />
        </div>
        <div className="indicator-row">
          <label>
            <input type="checkbox" checked={value.bollinger.on} onChange={(e) => set('bollinger', { on: e.target.checked })} />
            {t.chart.bollinger}
          </label>
          <NumberField label={t.chart.period} value={value.bollinger.period} onChange={(period) => set('bollinger', { period })} />
          <NumberField label={t.chart.deviations} value={value.bollinger.mult} min={0.5} max={5} step={0.5} onChange={(mult) => set('bollinger', { mult })} />
        </div>
        <label className="indicator-row" title={t.chart.vwapHint}>
          <input type="checkbox" checked={value.vwap} onChange={(e) => set('vwap', e.target.checked)} />
          VWAP
        </label>
        <div className="indicator-row">
          <label>
            <input type="checkbox" checked={value.rsi.on} onChange={(e) => set('rsi', { on: e.target.checked })} />
            RSI
          </label>
          <NumberField label={t.chart.period} value={value.rsi.period} onChange={(period) => set('rsi', { period })} />
        </div>
        <div className="indicator-row">
          <label>
            <input type="checkbox" checked={value.macd.on} onChange={(e) => set('macd', { on: e.target.checked })} />
            MACD
          </label>
          <NumberField label={t.chart.fast} value={value.macd.fast} onChange={(fast) => set('macd', { fast })} />
          <NumberField label={t.chart.slow} value={value.macd.slow} onChange={(slow) => set('macd', { slow })} />
          <NumberField label={t.chart.signal} value={value.macd.signal} onChange={(signal) => set('macd', { signal })} />
        </div>
        <div className="indicator-row">
          <label>
            <input type="checkbox" checked={value.atr.on} onChange={(e) => set('atr', { on: e.target.checked })} />
            ATR
          </label>
          <NumberField label={t.chart.period} value={value.atr.period} onChange={(period) => set('atr', { period })} />
        </div>
      </div>
    </details>
  )
}
