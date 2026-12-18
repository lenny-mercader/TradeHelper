import {
  CandlestickSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  PriceScaleMode,
  type IChartApi,
  type UTCTimestamp,
} from 'lightweight-charts'
import { useEffect, useRef, useState } from 'react'
import { formatLocal, formatVolume } from '../format'
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import type { Bar } from '../trading/bars'

type Props = {
  bars: Bar[]
  currency: string | null
  /** Intraday bars show the time of day on the axis and in the legend. */
  intraday: boolean
  /** Weekly bars (MAX): the legend says "week of". */
  weekly: boolean
}

function readColors() {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  return { text: v('--muted'), grid: v('--grid'), up: v('--up'), down: v('--down') }
}

/** Candlesticks and volume in the stock's own currency, with the hovered bar's values spelled out. */
export function CandleChart({ bars, currency, intraday, weekly }: Props) {
  const t = useT()
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const [hovered, setHovered] = useState<Bar | null>(null)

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
    chart.timeScale().fitContent()

    const byTime = new Map(bars.map((b) => [b.time, b]))
    chart.subscribeCrosshairMove((param) => {
      setHovered(param.time === undefined ? null : (byTime.get(param.time as number) ?? null))
    })
    return () => {
      chart.remove()
      chartRef.current = null
    }
  }, [bars, intraday, weekly])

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
      <div ref={containerRef} className="candle-chart" />
      <p className="muted small beginner-only">{intraday ? c.helpIntraday : weekly ? c.helpWeekly : c.help}</p>
    </>
  )
}
