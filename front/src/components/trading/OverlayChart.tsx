import {
  ColorType,
  createChart,
  CrosshairMode,
  type IChartApi,
  type ISeriesApi,
  LineSeries,
  type MouseEventParams,
  PriceScaleMode,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { formatPercent, trendClass } from '../../format'
import { useApi } from '../../hooks/useApi'
import { usePolling } from '../../hooks/usePolling'
import { type BarSet, isIntradayStep, loadBars, type Timeframe, TIMEFRAMES, TRADING_DEFAULT_STEP } from '../../trading/bars'
import { DrawingLayer, TimeAxis } from '../../trading/drawings'
import { Status } from '../Status'
import type { DrawHub } from './sync'
import { useT } from '../../i18n/context'
import { DrawingHint, DrawingToolbar } from './DrawingToolbar'
import { useDrawingTools } from './useDrawingTools'

/** Drawings of the overlay chart are its own, not any one stock's. */
export const OVERLAY_DRAWINGS_KEY = '__overlay__'

type Loaded = { symbol: string; set: BarSet | null; error: string | null }

function readColors() {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  return {
    text: v('--muted'),
    grid: v('--grid'),
    accent: v('--accent'),
    series: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => v(`--series-${i}`)),
  }
}

type Props = {
  symbols: string[]
  timeframe: Timeframe
  onTimeframe: (tf: Timeframe) => void
  onRemove: (symbol: string) => void
  drawColor: string | null
  /** The grid's drawings hub, so "clear all drawings" clears this chart too. */
  drawHub: DrawHub
  /** Shown in the legend while more stocks can be added. */
  addSlot?: ReactNode
}

/**
 * Every stock of the grid on one chart, as lines on a percentage axis: each line shows its change
 * since the first bar on screen, so stocks of any price and currency compare directly (zooming
 * or scrolling moves the reference).
 */
export function OverlayChart({ symbols, timeframe: tf, onTimeframe, onRemove, drawColor, drawHub, addSlot }: Props) {
  const t = useT()
  const tick = usePolling(120_000, tf === '1D')
  const key = `${symbols.join(',')}:${tf}:${tf === '1D' ? tick : 0}`
  const data = useApi(
    symbols.length ? key : null,
    () =>
      Promise.all(
        symbols.map((symbol) =>
          loadBars(symbol, tf).then(
            (set): Loaded => ({ symbol, set, error: null }),
            (err: unknown): Loaded => ({ symbol, set: null, error: err instanceof Error ? err.message : String(err) }),
          ),
        ),
      ),
    { keepPrevious: true },
  )
  // keepPrevious may hold another selection or time frame: wait for the matching data.
  const loaded =
    data.data &&
    data.data.length === symbols.length &&
    data.data.every((l, i) => l.symbol === symbols[i] && (!l.set || l.set.timeframe === tf))
      ? data.data
      : null

  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<{ symbol: string; series: ISeriesApi<'Line'>; set: BarSet }[]>([])
  const colors = useMemo(() => readColors(), [])
  const colorOf = (i: number) => colors.series[i % colors.series.length]
  const layer = useMemo(
    // No prices in drawing labels: the axis is in %, and they would be the first stock's prices.
    () =>
      new DrawingLayer(
        { line: colors.accent, fill: 'rgba(120, 150, 255, 0.12)', text: colors.text, fib: colors.series },
        { priceLabels: false, barsLabel: t.draw.bars },
      ),
    [colors, t],
  )
  const [legend, setLegend] = useState<Record<string, number | null>>({})

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: colors.text,
        fontFamily: 'system-ui, sans-serif',
      },
      grid: { vertLines: { color: colors.grid }, horzLines: { color: colors.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      // Percentage: each line's change since the first bar on screen.
      rightPriceScale: { borderColor: colors.grid, mode: PriceScaleMode.Percentage },
      timeScale: { borderColor: colors.grid, rightOffset: 4, lockVisibleTimeRangeOnResize: true },
    })
    chartRef.current = chart
    return () => {
      chart.remove()
      chartRef.current = null
      seriesRef.current = []
    }
  }, [colors])

  const { drawings, setDrawings, tool, pickTool } = useDrawingTools({
    chartRef,
    containerRef,
    layer,
    storageKey: OVERLAY_DRAWINGS_KEY,
    color: drawColor,
  })

  useEffect(
    () =>
      drawHub.register(OVERLAY_DRAWINGS_KEY, {
        toFraction: (p) => layer.toFraction(p),
        fromFraction: (f) => layer.fromFraction(f),
        add: (d) => setDrawings((ds) => [...ds, d]),
        removeGroup: (group) => setDrawings((ds) => ds.filter((d) => d.group !== group)),
        clear: () => setDrawings([]),
      }),
    [drawHub, layer, setDrawings],
  )

  // Lines: rebuilt when the data changes. Drawings are anchored to the first line's prices.
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !loaded) return
    for (const { series } of seriesRef.current) {
      if (seriesRef.current[0]?.series === series) series.detachPrimitive(layer)
      chart.removeSeries(series)
    }
    seriesRef.current = []
    loaded.forEach((l) => {
      if (!l.set?.bars.length) return
      const series = chart.addSeries(LineSeries, {
        color: colorOf(symbols.indexOf(l.symbol)),
        lineWidth: 2,
        title: l.symbol,
        priceLineVisible: false,
      })
      series.setData(l.set.bars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close })))
      seriesRef.current.push({ symbol: l.symbol, series, set: l.set })
    })
    const first = seriesRef.current[0]
    if (first) {
      layer.setAxis(new TimeAxis(first.set.bars))
      first.series.attachPrimitive(layer)
    }
    chart.timeScale().applyOptions({ timeVisible: isIntradayStep(TRADING_DEFAULT_STEP[tf]), secondsVisible: false })
    chart.timeScale().fitContent()
    // colorOf only reads the constant palette.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, layer, tf])

  // Legend: each stock's change since the first bar on screen, at the pointer or the last bar.
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const update = (time?: number) => {
      const range = chart.timeScale().getVisibleRange()
      const from = range ? (range.from as number) : -Infinity
      const to = time ?? (range ? (range.to as number) : Infinity)
      const next: Record<string, number | null> = {}
      for (const { symbol, set } of seriesRef.current) {
        const visible = set.bars.filter((b) => b.time >= from && b.time <= to)
        const base = visible[0]?.close
        const last = visible[visible.length - 1]?.close
        next[symbol] = base && last ? (last / base - 1) * 100 : null
      }
      setLegend(next)
    }
    const onMove = (param: MouseEventParams<Time>) => update(param.time as number | undefined)
    const onRange = () => update()
    chart.subscribeCrosshairMove(onMove)
    chart.timeScale().subscribeVisibleTimeRangeChange(onRange)
    update()
    return () => {
      chart.unsubscribeCrosshairMove(onMove)
      chart.timeScale().unsubscribeVisibleTimeRangeChange(onRange)
    }
  }, [loaded])

  const errors = (loaded ?? []).filter((l) => l.error)

  return (
    <article className={`trading-chart overlay-chart${tool ? ' drawing' : ''}`}>
      <header className="overlay-legend">
        {symbols.map((symbol, i) => (
          <span key={symbol} className="overlay-legend-item">
            <span className="swatch" style={{ background: colorOf(i) }} />
            <Link to={`/stock/${encodeURIComponent(symbol)}`}>
              <strong>{symbol}</strong>
            </Link>
            {legend[symbol] != null && (
              <span className={`small ${trendClass(legend[symbol])}`}>{formatPercent(legend[symbol])}</span>
            )}
            <button type="button" className="link" title={t.chart.remove(symbol)} onClick={() => onRemove(symbol)}>
              ×
            </button>
          </span>
        ))}
        {addSlot}
      </header>

      <div className="trading-toolbar">
        <div className="segmented" role="group" aria-label={t.chart.timeframe}>
          {TIMEFRAMES.map((id) => (
            <button key={id} type="button" title={t.ranges.title[id]} aria-pressed={id === tf} onClick={() => onTimeframe(id)}>
              {t.ranges.short[id]}
            </button>
          ))}
        </div>
        <span className="muted small">{t.chart.overlayAxis}</span>
        <DrawingToolbar
          tool={tool}
          onPick={pickTool}
          count={drawings.length}
          onClear={() => setDrawings([])}
          clearLabel={t.chart.overlayClear}
        />
      </div>
      <DrawingHint tool={tool} />
      {errors.length > 0 && (
        <p className="error small">{errors.map((e) => t.perfChart.error(e.symbol, e.error ?? "")).join(' · ')}</p>
      )}

      <div className="trading-chart-body">
        <div ref={containerRef} className="trading-chart-canvas" />
        {(!loaded || symbols.length === 0) && (
          <div className="trading-chart-overlay">
            {symbols.length === 0 ? (
              <p className="muted">{t.chart.overlayEmpty}</p>
            ) : (
              <Status loading={data.loading} error={data.error} loadingText={t.chart.overlayLoading} />
            )}
          </div>
        )}
      </div>
    </article>
  )
}
