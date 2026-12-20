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
  type UTCTimestamp,
} from 'lightweight-charts'
import { useEffect, useRef, useState } from 'react'
import { formatLocal, formatVolume } from '../format'
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import type { Bar } from '../trading/bars'
import { bollinger, rsi, sma, type IndicatorId } from '../trading/indicators'

type Props = {
  bars: Bar[]
  currency: string | null
  /** Intraday bars show the time of day on the axis and in the legend. */
  intraday: boolean
  /** Weekly bars (MAX): the legend says "week of". */
  weekly: boolean
  /** Pro mode: overlays (moving averages, Bollinger bands) and the RSI in a pane below. */
  indicators?: IndicatorId[]
}

const SMA_COLORS = { sma20: '#f59e0b', sma50: '#8b5cf6' }

function readColors() {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  return { text: v('--muted'), grid: v('--grid'), up: v('--up'), down: v('--down') }
}

/** Candlesticks and volume in the stock's own currency, with the hovered bar's values spelled out. */
export function CandleChart({ bars, currency, intraday, weekly, indicators = [] }: Props) {
  const t = useT()
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const [hovered, setHovered] = useState<Bar | null>(null)
  const shownIndicators = indicators.join(',')

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const colors = readColors()
    const precision = bars[bars.length - 1].close < 10 ? 3 : 2
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: colors.text,
        fontFamily: 'system-ui, sans-serif',
      },
      localization: {
        locale: intlTag(),
        priceFormatter: (v: number) =>
          v.toLocaleString(intlTag(), { minimumFractionDigits: precision, maximumFractionDigits: precision }),
      },
      grid: { vertLines: { visible: false }, horzLines: { color: colors.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.08, bottom: 0.25 },
        // Decades of history: equal moves in % look equal, and no negative prices on the axis.
        mode: weekly ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
      },
      timeScale: { borderVisible: false, timeVisible: intraday, secondsVisible: false, rightOffset: 2 },
      handleScroll: false,
      handleScale: false,
    })
    chartRef.current = chart

    const candles = chart.addSeries(CandlestickSeries, {
      upColor: colors.up,
      downColor: colors.down,
      wickUpColor: colors.up,
      wickDownColor: colors.down,
      borderVisible: false,
      priceFormat: { type: 'price', precision, minMove: 10 ** -precision },
    })
    candles.setData(bars.map((b) => ({ ...b, time: b.time as UTCTimestamp })))

    // Volume at the bottom, on its own hidden scale.
    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: 'volume',
      priceFormat: { type: 'volume' },
      lastValueVisible: false,
      priceLineVisible: false,
    })
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } })
    volume.setData(
      bars.map((b) => ({
        time: b.time as UTCTimestamp,
        value: b.volume,
        color: `${b.close >= b.open ? colors.up : colors.down}59`, // hex colours + 35 % opacity
      })),
    )
    // Indicators over the shown bars (the first ones have none: not enough bars before them).
    const closes = bars.map((b) => b.close)
    const line = (values: (number | null)[], color: string, pane = 0, dashed = false) => {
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
      s.setData(
        bars.flatMap((b, i) => (values[i] == null ? [] : [{ time: b.time as UTCTimestamp, value: values[i]! }])),
      )
      return s
    }
    const wanted = new Set(shownIndicators.split(','))
    if (wanted.has('sma20')) line(sma(closes, 20), SMA_COLORS.sma20)
    if (wanted.has('sma50')) line(sma(closes, 50), SMA_COLORS.sma50)
    if (wanted.has('bollinger')) {
      const bands = bollinger(closes)
      line(bands.upper, colors.text, 0, true)
      line(bands.lower, colors.text, 0, true)
    }
    if (wanted.has('rsi')) {
      const r = line(rsi(closes), '#0ea5e9', 1)
      r.createPriceLine({ price: 70, color: colors.down, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: '' })
      r.createPriceLine({ price: 30, color: colors.up, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: '' })
      r.applyOptions({ priceFormat: { type: 'price', precision: 0, minMove: 1 } })
      chart.panes()[1]?.setHeight(140)
    }
    chart.timeScale().fitContent()

    const byTime = new Map(bars.map((b) => [b.time, b]))
    chart.subscribeCrosshairMove((param) => {
      setHovered(param.time === undefined ? null : (byTime.get(param.time as number) ?? null))
    })
    return () => {
      chart.remove()
      chartRef.current = null
    }
  }, [bars, intraday, weekly, shownIndicators])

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
      <div ref={containerRef} className={indicators.includes('rsi') ? 'candle-chart with-rsi' : 'candle-chart'} />
      <p className="muted small beginner-only">{intraday ? c.helpIntraday : weekly ? c.helpWeekly : c.help}</p>
    </>
  )
}
