import {
  CandlestickSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { formatLocal, formatVolume } from '../format'
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import type { Bar } from '../trading/bars'
import { bollinger, rsi, sma, type IndicatorId } from '../trading/indicators'
import { GESTURES, navigate, type Navigation, TIME_SCALE } from '../trading/navigate'
import { numberMarks, priceDecimals } from '../trading/scale'
import { ChartControls } from './ChartControls'

type Props = {
  bars: Bar[]
  /** Index of the first bar of the starting view (the ones before: scroll back). */
  start: number
  /** Another value: another chart, shown from its starting view. */
  viewKey: string
  /** Bars older than the first one can be loaded. */
  more: boolean
  onMore: () => void
  log: boolean
  onLog: (log: boolean) => void
  currency: string | null
  /** Intraday bars show the time of day on the axis and in the legend. */
  intraday: boolean
  /** Weekly bars (MAX): the legend says "week of". */
  weekly: boolean
  /** Pro mode: overlays (moving averages, Bollinger bands) and the RSI in a pane below. */
  indicators?: IndicatorId[]
}

function readColors() {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  return {
    text: v('--muted'),
    grid: v('--grid'),
    up: v('--up'),
    down: v('--down'),
    sma20: v('--average-short'),
    sma50: v('--average-long'),
    rsi: v('--rsi'),
    font: v('--font-chart'),
  }
}

/** Candlesticks and volume in the stock's own currency, with the hovered bar's values spelled out. */
export function CandleChart(props: Props) {
  const { bars, start, viewKey, currency, intraday, weekly, log, onLog, indicators = [] } = props
  const t = useT()
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const navRef = useRef<Navigation | null>(null)
  const drawRef = useRef<((bars: Bar[]) => void) | null>(null)
  const [moved, setMoved] = useState(false)
  const [hovered, setHovered] = useState<Bar | null>(null)
  const shownIndicators = indicators.join(',')
  // What the chart's own events read: the latest props, without building it again.
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const colors = readColors()
    const precision = () => priceDecimals(latest.current.bars.at(-1)?.close ?? 1)
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: colors.text,
        fontFamily: colors.font,
        attributionLogo: false, // credited in the footer
      },
      localization: {
        locale: intlTag(),
        priceFormatter: (v: number) =>
          v.toLocaleString(intlTag(), { minimumFractionDigits: precision(), maximumFractionDigits: precision() }),
        // The room kept for the volumes goes below zero, where no price is.
        tickmarksPriceFormatter: (v: readonly number[]) => numberMarks(v).map((mark, i) => (v[i] < 0 ? '' : mark)),
      },
      grid: { vertLines: { visible: false }, horzLines: { color: colors.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderVisible: false,
        entireTextOnly: true,
        scaleMargins: { top: 0.08, bottom: 0.25 },
      },
      timeScale: { ...TIME_SCALE, borderVisible: false, timeVisible: intraday, secondsVisible: false },
      ...GESTURES,
    })
    chartRef.current = chart

    const candles = chart.addSeries(CandlestickSeries, {
      upColor: colors.up,
      downColor: colors.down,
      wickUpColor: colors.up,
      wickDownColor: colors.down,
      borderVisible: false,
    })

    // Volume at the bottom, on its own hidden scale.
    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: 'volume',
      priceFormat: { type: 'volume' },
      lastValueVisible: false,
      priceLineVisible: false,
    })
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } })
    // Indicators over every bar loaded (the first ones have none: not enough bars before them).
    const lines: { series: ISeriesApi<'Line'>; values: (closes: number[]) => (number | null)[] }[] = []
    const line = (values: (closes: number[]) => (number | null)[], color: string, pane = 0, dashed = false) => {
      const s = chart.addSeries(
        LineSeries,
        {
          color,
          lineWidth: 1,
          lineStyle: dashed ? LineStyle.Dashed : LineStyle.Solid,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        },
        pane,
      )
      lines.push({ series: s, values })
      return s
    }
    const wanted = new Set(shownIndicators.split(','))
    if (wanted.has('sma20')) line((c) => sma(c, 20), colors.sma20)
    if (wanted.has('sma50')) line((c) => sma(c, 50), colors.sma50)
    if (wanted.has('bollinger')) {
      line((c) => bollinger(c).upper, colors.text, 0, true)
      line((c) => bollinger(c).lower, colors.text, 0, true)
    }
    if (wanted.has('rsi')) {
      const r = line((c) => rsi(c), colors.rsi, 1)
      r.createPriceLine({ price: 70, color: colors.down, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: '' })
      r.createPriceLine({ price: 30, color: colors.up, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: '' })
      r.applyOptions({ priceFormat: { type: 'price', precision: 0, minMove: 1 } })
      chart.panes()[1]?.setHeight(140)
    }

    let byTime = new Map<number, Bar>()
    drawRef.current = (bars) => {
      byTime = new Map(bars.map((b) => [b.time, b]))
      const digits = precision()
      const time = (b: Bar) => b.time as UTCTimestamp
      candles.applyOptions({ priceFormat: { type: 'price', precision: digits, minMove: 10 ** -digits } })
      candles.setData(bars.map((b) => ({ ...b, time: time(b) })))
      volume.setData(
        bars.map((b) => ({
          time: time(b),
          value: b.volume,
          color: `${b.close >= b.open ? colors.up : colors.down}59`, // hex colours + 35 % opacity
        })),
      )
      const closes = bars.map((b) => b.close)
      for (const { series, values } of lines) {
        const all = values(closes)
        series.setData(bars.flatMap((b, i) => (all[i] == null ? [] : [{ time: time(b), value: all[i]! }])))
      }
    }
    drawRef.current(latest.current.bars)
    const nav = navigate(chart, el, {
      home: () => ({ from: latest.current.start - 0.5, to: latest.current.bars.length + 0.5 }),
      length: () => latest.current.bars.length,
      more: () => latest.current.more,
      onMore: () => latest.current.onMore(),
      onMoved: setMoved,
    })
    navRef.current = nav
    nav.reset()
    chart.subscribeCrosshairMove((param) => {
      setHovered(param.time === undefined ? null : (byTime.get(param.time as number) ?? null))
    })
    return () => {
      nav.dispose()
      chart.remove()
      chartRef.current = null
      navRef.current = null
      drawRef.current = null
    }
  }, [intraday, shownIndicators])

  // Older or newer bars: the view stays where the visitor left it.
  useEffect(() => {
    drawRef.current?.(bars)
    navRef.current?.settle()
  }, [bars, start])
  useEffect(() => navRef.current?.reset(), [viewKey])
  useEffect(() => {
    chartRef.current?.priceScale('right').applyOptions({ mode: log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal })
  }, [log, intraday, shownIndicators])

  const shown = hovered ?? bars[bars.length - 1]
  const money = (v: number) => formatLocal(v, currency)
  const day = new Intl.DateTimeFormat(intlTag(), {
    day: 'numeric',
    month: 'short',
    year: intraday ? undefined : 'numeric',
    hour: intraday ? '2-digit' : undefined,
    minute: intraday ? '2-digit' : undefined,
    timeZone: 'UTC', // bar times are already shifted for display
  })
  const when = shown ? day.format(new Date(shown.time * 1000)) : ''
  const c = t.priceChart.candle

  return (
    <>
      {shown && (
        <dl className="candle-legend small">
          <div className="muted">{weekly ? t.priceChart.weekOf(when) : when}</div>
          <div><dt>{c.open}</dt><dd>{money(shown.open)}</dd></div>
          <div><dt>{c.high}</dt><dd>{money(shown.high)}</dd></div>
          <div><dt>{c.low}</dt><dd>{money(shown.low)}</dd></div>
          <div>
            <dt>{c.close}</dt>
            <dd className={shown.close >= shown.open ? 'up' : 'down'}>{money(shown.close)}</dd>
          </div>
          <div><dt>{c.volume}</dt><dd>{formatVolume(shown.volume)}</dd></div>
        </dl>
      )}
      <div className={`curve-chart ${indicators.includes('rsi') ? 'candle-chart with-rsi' : 'candle-chart'}`}>
        <div ref={containerRef} className="curve-chart-canvas" tabIndex={0} role="group" aria-label={t.chartNav.help} />
        <ChartControls nav={navRef} moved={moved} log={log} onLog={onLog} />
      </div>
      <p className="muted small beginner-only">{intraday ? c.helpIntraday : weekly ? c.helpWeekly : c.help}</p>
    </>
  )
}
