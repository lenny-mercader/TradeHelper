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
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useApi } from '../../hooks/useApi'
import { usePolling } from '../../hooks/usePolling'
import { type BarSet, extend, isIntradayStep, loadBars, loadOlder, olderRange, type Timeframe, TRADING_DEFAULT_STEP } from '../../trading/bars'
import { GESTURES, navigate, type Navigation, TIME_SCALE } from '../../trading/navigate'
import { formatPercent } from '../../format'
import { intlTag } from '../../i18n/locale'
import { percentMarks } from '../../trading/scale'
import { ChartControls } from '../ChartControls'
import { DrawingLayer, TimeAxis } from '../../trading/drawings'
import { Status } from '../Status'
import type { DrawHub } from './sync'
import { useT } from '../../i18n/context'
import { ClearDrawings } from './DrawingToolbar'
import { resolveColor } from './resolveColor'
import { type Tool, useDrawingTools } from './useDrawingTools'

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
    font: v('--font-chart'),
    series: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => v(`--series-${i}`)),
  }
}

type Props = {
  symbols: string[]
  timeframe: Timeframe
  colorOf: (symbol: string) => string
  /** Each stock's change since the first bar on screen, at the pointer: shown by the bar of stocks. */
  onLegend: (changes: Record<string, number | null>) => void
  /** The stock whose line comes forward. */
  active: string | null
  /** The drawing tool in hand. */
  tool: Tool | null
  drawColor: string | null
  /** The grid's drawings hub, so "clear all drawings" clears this chart too. */
  drawHub: DrawHub
}

/**
 * Every stock of the grid on one chart, as lines on a percentage axis: each line shows its change
 * since the first bar on screen, so stocks of any price and currency compare directly (zooming
 * or scrolling moves the reference).
 */
export function OverlayChart({ symbols, timeframe: tf, colorOf, onLegend, active, tool, drawColor, drawHub }: Props) {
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

  // Bars before the period, once the visitor scrolls back or zooms out to its start.
  const step = TRADING_DEFAULT_STEP[tf]
  const range = loaded?.find((l) => l.set)?.set?.range ?? null
  const older = olderRange(step, range)
  const olderKey = older ? `${symbols.join(',')}:${older}` : null
  const [wanted, setWanted] = useState<string | null>(null)
  const past = useApi(olderKey && wanted === olderKey ? olderKey : null, () =>
    Promise.all(symbols.map((s) => loadOlder(s, step, older!).catch(() => []))),
  )
  const shown = useMemo(
    () => (loaded && past.data ? loaded.map((l, i) => (l.set ? { ...l, set: extend(l.set, past.data![i] ?? []) } : l)) : loaded),
    [loaded, past.data],
  )
  const viewKey = `${symbols.join(',')}|${tf}`
  const navRef = useRef<Navigation | null>(null)
  const [moved, setMoved] = useState(false)
  /** Every time on the axis, and where the period starts. */
  const drawnRef = useRef<{ key: string; times: number[]; start: number } | null>(null)
  const moreRef = useRef<{ more: boolean; ask: () => void; busy: boolean }>({ more: false, ask: () => {}, busy: false })
  useLayoutEffect(() => {
    moreRef.current = {
      more: olderKey !== null && !past.data && !past.error,
      ask: () => setWanted(olderKey),
      busy: tool !== null,
    }
  })

  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<{ symbol: string; series: ISeriesApi<'Line'>; set: BarSet }[]>([])
  const colors = useMemo(() => readColors(), [])
  const layer = useMemo(
    // No prices in drawing labels: the axis is in %, and they would be the first stock's prices.
    () =>
      new DrawingLayer(
        { line: colors.accent, fill: 'rgba(120, 150, 255, 0.12)', text: colors.text, fib: colors.series },
        { priceLabels: false, barsLabel: t.draw.bars },
      ),
    [colors, t],
  )

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: colors.text,
        fontFamily: colors.font,
        attributionLogo: false, // credited in the footer
      },
      grid: { vertLines: { color: colors.grid }, horzLines: { color: colors.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      // Percentage: each line's change since the first bar on screen.
      rightPriceScale: { borderColor: colors.grid, mode: PriceScaleMode.Percentage },
      localization: { locale: intlTag(), percentageFormatter: (v: number) => formatPercent(v), tickmarksPercentageFormatter: percentMarks },
      timeScale: { ...TIME_SCALE, borderColor: colors.grid },
      ...GESTURES,
    })
    chartRef.current = chart
    const nav = navigate(chart, el, {
      home: () => {
        const { times, start } = drawnRef.current ?? { times: [], start: 0 }
        return { from: start - 0.5, to: times.length + 2 }
      },
      length: () => drawnRef.current?.times.length ?? 0,
      more: () => moreRef.current.more,
      onMore: () => moreRef.current.ask(),
      onMoved: setMoved,
      busy: () => moreRef.current.busy,
    })
    navRef.current = nav
    return () => {
      nav.dispose()
      navRef.current = null
      drawnRef.current = null
      chart.remove()
      chartRef.current = null
      seriesRef.current = []
    }
  }, [colors])

  const { drawings, setDrawings } = useDrawingTools({
    tool,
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
    if (!chart || !shown) return
    const before = drawnRef.current
    const kept = before?.key === viewKey && navRef.current?.moved() ? chart.timeScale().getVisibleLogicalRange() : null
    for (const { series } of seriesRef.current) {
      if (seriesRef.current[0]?.series === series) series.detachPrimitive(layer)
      chart.removeSeries(series)
    }
    seriesRef.current = []
    shown.forEach((l) => {
      if (!l.set?.bars.length) return
      const series = chart.addSeries(LineSeries, {
        color: resolveColor(colorOf(l.symbol)),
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
    const sets = seriesRef.current.map((s) => s.set)
    const times = [...new Set(sets.flatMap((s) => s.bars.map((b) => b.time)))].sort((a, b) => a - b)
    const from = Math.min(...sets.map((s) => s.bars[s.start].time))
    drawnRef.current = { key: viewKey, times, start: Math.max(0, times.indexOf(from)) }
    const shift = kept ? Math.max(0, times.indexOf(before!.times[0])) : 0
    if (kept) chart.timeScale().setVisibleLogicalRange({ from: kept.from + shift, to: kept.to + shift })
    else if (before?.key !== viewKey) navRef.current?.reset()
    navRef.current?.settle()
    // A stock keeps its color as long as it is compared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, viewKey, layer, tf])

  // The stock pointed at in the bar above: its line comes forward, the others fade.
  useEffect(() => {
    for (const { symbol, series } of seriesRef.current) {
      const color = resolveColor(colorOf(symbol))
      const faded = active !== null && active !== symbol && /^#[0-9a-f]{6}$/i.test(color)
      series.applyOptions({ color: faded ? `${color}40` : color, lineWidth: active === symbol ? 3 : 2 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, shown])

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
      onLegend(next)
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
  }, [shown, onLegend])

  const errors = (loaded ?? []).filter((l) => l.error)

  return (
    <article className={`trading-chart overlay-chart${tool ? ' drawing' : ''}`}>
      <header className="trading-chart-head">
        <span className="muted small">{t.chart.overlayAxis}</span>
        <ClearDrawings count={drawings.length} label={t.chart.overlayClear} onClear={() => setDrawings([])} />
      </header>
      {errors.length > 0 && (
        <p className="error small">{errors.map((e) => t.perfChart.error(e.symbol, e.error ?? "")).join(' · ')}</p>
      )}

      <div className="trading-chart-body">
        <div ref={containerRef} className="trading-chart-canvas" tabIndex={0} role="group" aria-label={t.chartNav.help} />
        <ChartControls nav={navRef} moved={moved} />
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
