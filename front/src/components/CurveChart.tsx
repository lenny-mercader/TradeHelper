import {
  AreaSeries,
  ColorType,
  createChart,
  CrosshairMode,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  LineSeries,
  LineStyle,
  type LineWidth,
  PriceScaleMode,
  type UTCTimestamp,
} from 'lightweight-charts'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import { GESTURES, lineView, navigate, type Navigation, TIME_SCALE } from '../trading/navigate'
import { priceDecimals } from '../trading/scale'
import { ChartControls } from './ChartControls'
import { resolveColor } from './trading/resolveColor'

export type Curve = {
  id: string
  /** One value per time; null before the first one. */
  values: (number | null)[]
  /** `#rrggbb` or `var(--name)`. */
  color: string
  width?: LineWidth
  /** Another curve is brought forward. */
  faded?: boolean
  /** Filled down to the axis. */
  area?: boolean
  /** Draw the last quote against the price axis. */
  showLast?: boolean
}

/** A horizontal line; `pinned` ones stay on screen in the starting view. */
export type Level = { value: number; label?: string; dashed?: boolean; pinned?: boolean }

type Props = {
  /** Seconds, increasing (see trading/bars for the time zone). */
  times: number[]
  curves: Curve[]
  levels?: Level[]
  /** Index of the first point of the starting view: the ones before are reached by scrolling back. */
  start?: number
  /** Another value: another chart, shown from its starting view. */
  viewKey: string
  intraday?: boolean
  /** Text of the axis marks. */
  marks: (values: readonly number[]) => string[]
  /** Offers a logarithmic axis; `log` is its state. */
  log?: boolean
  onLog?: (log: boolean) => void
  /** Points older than the first one can be loaded. */
  more?: boolean
  onMore?: () => void
  onReset?: () => void
  /** Content of the tooltip at a point; `near`: the curve under the pointer, if any. */
  tooltip: (index: number, near: string | null) => ReactNode
  onNear?: (id: string | null) => void
  className: string
  busy?: boolean
}

/** Pointer to curve, in pixels, to call it pointed at. */
const NEAR = 14

const alpha = (color: string, hex: string) => (/^#[0-9a-f]{6}$/i.test(color) ? `${color}${hex}` : color)

type Hover = { index: number; x: number; width: number; near: string | null }

/** Curves over time, to move through and zoom (see trading/navigate). */
export function CurveChart(props: Props) {
  const { times, curves, levels, start = 0, viewKey, intraday = false, log, onLog, tooltip, className, busy } = props
  const t = useT()
  const locale = intlTag()
  const boxRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const navRef = useRef<Navigation | null>(null)
  const seriesRef = useRef(new Map<string, ISeriesApi<'Line'> | ISeriesApi<'Area'>>())
  const linesRef = useRef<{ on: ISeriesApi<'Line'> | ISeriesApi<'Area'>; line: IPriceLine }[]>([])
  const [moved, setMoved] = useState(false)
  const [hover, setHover] = useState<Hover | null>(null)
  const indexOf = useMemo(() => new Map(times.map((time, i) => [time, i])), [times])

  // What the chart's own events read: the latest props, without subscribing again.
  const latest = useRef({ ...props, start, indexOf })
  useLayoutEffect(() => {
    latest.current = { ...props, start, indexOf }
  })

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const css = getComputedStyle(document.documentElement)
    const muted = css.getPropertyValue('--muted').trim()
    const grid = css.getPropertyValue('--grid').trim()
    const font = css.getPropertyValue('--font-chart').trim()
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: muted,
        fontFamily: font,
        attributionLogo: false, // credited in the footer
      },
      localization: { locale: intlTag(), tickmarksPriceFormatter: (v: readonly number[]) => latest.current.marks(v) },
      grid: { vertLines: { visible: false }, horzLines: { color: grid } },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: muted, style: LineStyle.Dashed, labelVisible: false },
        horzLine: { visible: false, labelVisible: false },
      },
      rightPriceScale: { visible: false },
      leftPriceScale: { visible: false },
      // Align the first and last date labels inside the plot, even with years of daily points.
      timeScale: { ...TIME_SCALE, borderVisible: false, secondsVisible: false, fixLeftEdge: true, fixRightEdge: true },
      ...GESTURES,
    })
    chart.priceScale('right').applyOptions({ visible: true, borderVisible: false, entireTextOnly: true, scaleMargins: { top: 0.06, bottom: 0.06 } })
    chartRef.current = chart
    const nav = navigate(chart, el, {
      home: () => lineView(latest.current.start, latest.current.times.length, chart.timeScale().width()),
      length: () => latest.current.times.length,
      more: () => latest.current.more ?? false,
      onMore: () => latest.current.onMore?.(),
      onReset: () => latest.current.onReset?.(),
      onMoved: setMoved,
    })
    navRef.current = nav

    chart.subscribeCrosshairMove((param) => {
      const { indexOf, curves, onNear } = latest.current
      const index = param.time === undefined ? undefined : indexOf.get(param.time as number)
      if (index === undefined || !param.point) {
        setHover(null)
        onNear?.(null)
        return
      }
      let near: string | null = null
      let closest = NEAR
      for (const c of curves) {
        const value = c.values[index]
        const y = value == null ? null : seriesRef.current.get(c.id)?.priceToCoordinate(value)
        if (y == null || Math.abs(y - param.point.y) > closest) continue
        closest = Math.abs(y - param.point.y)
        near = c.id
      }
      setHover({ index, x: param.point.x, width: el.clientWidth, near })
      onNear?.(near)
    })
    const series = seriesRef.current
    return () => {
      nav.dispose()
      chart.remove()
      series.clear()
      linesRef.current = []
      chartRef.current = null
      navRef.current = null
    }
  }, [])

  useEffect(() => {
    chartRef.current?.applyOptions({ localization: { locale } })
  }, [locale])

  // The curves: added, removed, redrawn. Those that stay keep the view the visitor chose.
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const all = seriesRef.current
    for (const [id, s] of all) {
      if (curves.some((c) => c.id === id)) continue
      linesRef.current = linesRef.current.filter((l) => l.on !== s)
      chart.removeSeries(s)
      all.delete(id)
    }
    for (const c of curves) {
      let s = all.get(c.id)
      if (!s) {
        const common = { crosshairMarkerRadius: 3 }
        s = c.area ? chart.addSeries(AreaSeries, common) : chart.addSeries(LineSeries, common)
        all.set(c.id, s)
      }
      const last = c.values.findLast((v) => v !== null) ?? 1
      const decimals = priceDecimals(last)
      const minMove = 10 ** -decimals
      const format = c.showLast && new Intl.NumberFormat(intlTag(), {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
      s.applyOptions({
        priceLineVisible: !!c.showLast,
        lastValueVisible: !!c.showLast,
        priceFormat: format
          ? { type: 'custom', minMove, formatter: format.format }
          : { type: 'price', precision: decimals, minMove },
      })
      s.setData(
        times.flatMap((time, i) => {
          const value = c.values[i]
          return value == null ? [] : [{ time: time as UTCTimestamp, value }]
        }),
      )
    }
  }, [times, curves])

  useEffect(() => {
    for (const c of curves) {
      const s = seriesRef.current.get(c.id)
      const color = resolveColor(c.color)
      const stroke = c.faded ? alpha(color, '38') : color
      if (c.area)
        s?.applyOptions({ lineColor: stroke, topColor: alpha(color, '2e'), bottomColor: alpha(color, '00'), lineWidth: c.width ?? 2 })
      else s?.applyOptions({ color: stroke, lineWidth: c.width ?? 2 })
    }
  }, [curves])

  // Levels hang on the first curve, whose scale makes room for the pinned ones.
  useEffect(() => {
    for (const { on, line } of linesRef.current) on.removePriceLine(line)
    linesRef.current = []
    const first = curves[0] && seriesRef.current.get(curves[0].id)
    if (!first) return
    const muted = resolveColor('var(--muted)')
    const grid = resolveColor('var(--grid)')
    for (const l of levels ?? []) {
      const line = first.createPriceLine({
        price: l.value,
        color: muted,
        lineWidth: 1,
        lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
        axisLabelVisible: Boolean(l.label),
        axisLabelColor: grid,
        axisLabelTextColor: muted,
        title: l.label ?? '',
      })
      linesRef.current.push({ on: first, line })
    }
    const pinned = (levels ?? []).filter((l) => l.pinned).map((l) => l.value)
    first.applyOptions({
      autoscaleInfoProvider: (original: () => { priceRange: { minValue: number; maxValue: number } | null } | null) => {
        const info = original()
        if (!info?.priceRange || !pinned.length || navRef.current?.moved()) return info
        return {
          ...info,
          priceRange: {
            minValue: Math.min(info.priceRange.minValue, ...pinned),
            maxValue: Math.max(info.priceRange.maxValue, ...pinned),
          },
        }
      },
    })
  }, [levels, curves])

  useEffect(() => {
    chartRef.current
      ?.priceScale('right')
      .applyOptions({ mode: log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal })
  }, [log])

  useEffect(() => {
    chartRef.current?.timeScale().applyOptions({ timeVisible: intraday })
  }, [intraday])

  // Another chart (stock, period...): its starting view. More or newer points: the view stays.
  useEffect(() => navRef.current?.reset(), [viewKey])
  useEffect(() => {
    // Two points fill the width too: by default they are kept half of it apart at most.
    chartRef.current?.timeScale().applyOptions({ maxBarSpacing: times.length - start === 2 ? 10_000 : 0 })
    navRef.current?.settle()
  }, [times, start])

  const content = hover && hover.index < times.length ? tooltip(hover.index, hover.near) : null
  return (
    <div className={`${className} curve-chart`} aria-busy={busy}>
      <div ref={boxRef} className="curve-chart-canvas" tabIndex={0} role="group" aria-label={t.chartNav.help} />
      {content && hover && (
        <div
          className="curve-chart-tip"
          style={hover.x > hover.width / 2 ? { right: hover.width - hover.x + 14, top: 8 } : { left: hover.x + 14, top: 8 }}
        >
          {content}
        </div>
      )}
      <ChartControls nav={navRef} moved={moved} log={log} onLog={onLog} />
    </div>
  )
}
