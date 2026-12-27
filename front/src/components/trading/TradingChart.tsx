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
  type MouseEventParams,
  PriceScaleMode,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { formatCompact, formatLocal, formatPercent, trendClass } from '../../format'
import { currentLocale } from '../../i18n/locale'
import { useApi } from '../../hooks/useApi'
import { usePolling } from '../../hooks/usePolling'
import { type Bar, barSpacing, type BarSet, extend, isIntradayStep, loadBars, loadOlder, olderRange, stepFor } from '../../trading/bars'
import { GESTURES, navigate, type Navigation, TIME_SCALE } from '../../trading/navigate'
import { numberMarks, percentMarks, priceDecimals, readsBetterInLog } from '../../trading/scale'
import { intlTag } from '../../i18n/locale'
import { ChartControls } from '../ChartControls'
import { DrawingLayer, TimeAxis } from '../../trading/drawings'
import {
  atr,
  bollinger,
  ema,
  heikinAshi,
  ichimoku,
  macd,
  obv,
  pivots,
  rsi,
  type Series,
  sma,
  stochastic,
  supertrend,
  vwap,
} from '../../trading/indicators'
import { CHART_SCALES, type ChartScale, type ChartSettings, type ChartType, type Indicators } from '../../trading/settings'
import { Status } from '../Status'
import type { DrawHub, SyncHub } from './sync'
import { useT } from '../../i18n/context'
import { ClearDrawings } from './DrawingToolbar'
import { PeriodPicker } from './PeriodPicker'
import { resolveColor } from './resolveColor'
import { type Tool, useDrawingTools } from './useDrawingTools'

type Colors = {
  text: string
  grid: string
  up: string
  down: string
  accent: string
  font: string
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
    font: v('--font-chart'),
    series: [1, 2, 3, 4, 5, 7].map((i) => v(`--series-${i}`)),
  }
}

const line = (bars: BarSet['bars'], values: Series) =>
  bars.flatMap((b, i) => (values[i] === null ? [] : [{ time: b.time as UTCTimestamp, value: values[i] as number }]))

type Props = {
  symbol: string
  settings: ChartSettings
  onSettings: (patch: Partial<ChartSettings>) => void
  /** Enlarges the chart, or puts it back among the others; none when it is alone by nature. */
  onToggleExpand?: () => void
  expanded: boolean
  /** Chart type, scale, indicators and data window: advanced mode, or an enlarged chart. */
  tools: boolean
  /** This chart has its own period (otherwise the grid's bar sets it for all). */
  ownPeriod: boolean
  /** The stock's color (a CSS value), for its name and its line. */
  color?: string
  sync: SyncHub | null
  /** The grid's drawings hub (copies, erasing everything). */
  drawHub: DrawHub
  /** "Draw on all charts": new drawings are copied to the other charts at the same place. */
  drawAll: boolean
  /** Color of new drawings (null: the default colors). */
  drawColor: string | null
  /** The drawing tool in hand. */
  tool: Tool | null
}

/** One stock in the trading grid: candlesticks, volume, indicators and drawings. */
export function TradingChart({
  symbol,
  settings,
  onSettings,
  onToggleExpand,
  expanded,
  tools,
  ownPeriod,
  color,
  sync,
  drawHub,
  drawAll,
  drawColor,
  tool,
}: Props) {
  const t = useT()
  const tf = settings.timeframe
  const barStep = stepFor(tf, settings.steps?.[tf])
  const intraday = isIntradayStep(barStep)
  // Today's bars follow the session: refetched every 2 minutes (the server caches as long).
  const tick = usePolling(120_000, tf === '1D')
  const data = useApi(`${symbol}:${tf}:${barStep}:${tf === '1D' ? tick : 0}`, () => loadBars(symbol, tf, barStep), {
    keepPrevious: true,
  })
  const loaded = data.data && data.data.symbol === symbol && data.data.timeframe === tf && data.data.step === barStep ? data.data : null
  // Bars before the period, once the visitor scrolls back or zooms out to its start.
  const older = loaded && olderRange(barStep, loaded.range)
  const olderKey = older ? `${symbol}:${older}` : null
  const [wanted, setWanted] = useState<string | null>(null)
  const past = useApi(olderKey && wanted === olderKey ? olderKey : null, () => loadOlder(symbol, barStep, older!))
  const set = useMemo(() => (loaded && past.data ? extend(loaded, past.data) : loaded), [loaded, past.data])
  const viewKey = `${symbol}|${tf}|${barStep}`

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
  /** The bars drawn, and the chart (stock, period, bar length) they belong to. */
  const drawnRef = useRef<{ key: string; bars: Bar[]; start: number; ahead: number } | null>(null)
  const navRef = useRef<Navigation | null>(null)
  const [moved, setMoved] = useState(false)
  const moreRef = useRef<{ more: boolean; ask: () => void; busy: boolean }>({ more: false, ask: () => {}, busy: false })
  useLayoutEffect(() => {
    moreRef.current = {
      more: olderKey !== null && !past.data && !past.error,
      ask: () => setWanted(olderKey),
      busy: tool !== null,
    }
  })
  const [hover, setHover] = useState<{ close: number; change: number | null } | null>(null)
  const labelsRef = useRef(new Map<ISeriesApi<SeriesType>, string>())
  const [readout, setReadout] = useState<Readout | null>(null)

  // Chart instance: created once, removed on unmount.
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
        panes: { separatorColor: colors.grid },
      },
      grid: { vertLines: { color: colors.grid }, horzLines: { color: colors.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      localization: {
        locale: intlTag(),
        tickmarksPriceFormatter: numberMarks,
        percentageFormatter: (v: number) => formatPercent(v),
        tickmarksPercentageFormatter: percentMarks,
      },
      rightPriceScale: { borderColor: colors.grid },
      // Resizing (grid layout, expand, full screen) keeps the same period on screen, stretched.
      timeScale: { ...TIME_SCALE, borderColor: colors.grid },
      ...GESTURES,
    })
    chartRef.current = chart
    const nav = navigate(chart, el, {
      home: () => {
        const { bars, start, ahead } = drawnRef.current ?? { bars: [], start: 0, ahead: 0 }
        return { from: start - 0.5, to: bars.length + ahead + 2 }
      },
      length: () => drawnRef.current?.bars.length ?? 0,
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
      mainRef.current = null
      extraRef.current = []
    }
  }, [colors])

  // Drawing tools (after the chart is created: their effects need it). With "draw on all", each
  // new drawing is copied to the other charts, and erasing it erases its copies.
  const { drawings, setDrawings } = useDrawingTools({
    tool,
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
    const bars = set.bars
    const before = drawnRef.current
    // The same chart with older or newer bars, or other indicators: the view the visitor chose stays.
    const kept = before?.key === viewKey && navRef.current?.moved() ? chart.timeScale().getVisibleLogicalRange() : null
    const shift = kept ? Math.max(0, bars.findIndex((b) => b.time === before!.bars[0]?.time)) : 0

    if (mainRef.current) {
      mainRef.current.detachPrimitive(layer)
      chart.removeSeries(mainRef.current)
    }
    for (const s of extraRef.current) chart.removeSeries(s)
    extraRef.current = []
    for (let i = chart.panes().length - 1; i > 0; i--) chart.removePane(i)

    const ind = settings.indicators
    const closes = bars.map((b) => b.close)
    const ohlc = bars.map((b) => ({ ...b, time: b.time as UTCTimestamp }))
    const digits = priceDecimals(closes.at(-1) ?? 1)
    const priceFormat = { type: 'price' as const, precision: digits, minMove: 10 ** -digits }
    // Room for what is drawn past the last bar (Ichimoku's cloud).
    let spare = 0

    // A line takes the stock's color, the one it has in the bar above the charts.
    const own = (color && resolveColor(color)) || colors.accent
    let main: ISeriesApi<SeriesType>
    if (settings.type === 'line') {
      main = chart.addSeries(LineSeries, { color: own, lineWidth: 2, priceFormat })
      main.setData(ohlc.map((b) => ({ time: b.time, value: b.close })))
    } else if (settings.type === 'area') {
      main = chart.addSeries(AreaSeries, {
        lineColor: own,
        // The theme's colors are #rrggbb: an alpha suffix fades it (the canvas has no color-mix).
        topColor: /^#[0-9a-f]{6}$/i.test(own) ? `${own}59` : own,
        bottomColor: /^#[0-9a-f]{6}$/i.test(own) ? `${own}00` : 'transparent',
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
    const labels = new Map<ISeriesApi<SeriesType>, string>()
    // `label`: its name in the data window (empty: left out); the series title by default.
    const add = <T extends ISeriesApi<SeriesType>>(s: T, label?: string) => {
      extra.push(s)
      labels.set(s, label ?? s.options().title)
      return s
    }

    if (ind.volume) {
      const vol = add(
        chart.addSeries(HistogramSeries, {
          priceScaleId: 'volume',
          priceFormat: { type: 'volume' },
          lastValueVisible: false,
          priceLineVisible: false,
        }),
        '',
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
    if (ind.vwap && bars.some((b) => b.volume > 0)) {
      const from = intraday ? 0 : set.start
      overlay([...new Array<null>(from).fill(null), ...vwap(bars.slice(from), intraday)], colors.series[2], 'VWAP')
    }
    if (ind.ichimoku?.on) {
      const ich = ichimoku(bars, ind.ichimoku.tenkan, ind.ichimoku.kijun, ind.ichimoku.senkou)
      spare = Math.max(0, ich.spanA.length - bars.length)
      // The leading spans go past the last bar: future times one bar apart, as the drawings' axis does.
      const step = barSpacing(bars)
      const lastTime = bars[bars.length - 1]?.time ?? 0
      const timeAt = (i: number) => (i < bars.length ? bars[i].time : lastTime + (i - bars.length + 1) * step) as UTCTimestamp
      const ahead = (values: Series) =>
        values.flatMap((v, i) => (v === null ? [] : [{ time: timeAt(i), value: v }]))
      overlay(ich.tenkan, colors.series[0], 'Tenkan')
      overlay(ich.kijun, colors.series[3], 'Kijun')
      overlay(ich.chikou, colors.series[5], 'Chikou')
      const spanStyle = { lineWidth: 1 as const, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }
      add(chart.addSeries(LineSeries, { ...spanStyle, color: colors.up, title: 'SSA' })).setData(ahead(ich.spanA))
      add(chart.addSeries(LineSeries, { ...spanStyle, color: colors.down, title: 'SSB' })).setData(ahead(ich.spanB))
    }
    if (ind.supertrend?.on) {
      const st = supertrend(bars, ind.supertrend.period, ind.supertrend.mult)
      const s = add(
        chart.addSeries(LineSeries, {
          lineWidth: 2,
          title: 'ST',
          lastValueVisible: false,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
        }),
      )
      // Green below the price in an uptrend, red above it in a downtrend; a gap where it flips.
      s.setData(
        bars.flatMap((b, i) => {
          const v = st.value[i]
          if (v === null) return []
          const flip = i > 0 && st.up[i - 1] !== null && st.up[i - 1] !== st.up[i]
          return flip
            ? [{ time: b.time as UTCTimestamp }]
            : [{ time: b.time as UTCTimestamp, value: v, color: st.up[i] ? colors.up : colors.down }]
        }),
      )
    }
    if (ind.pivots) {
      // Levels from the previous day intraday, the previous month on daily bars, the previous year on weekly ones.
      const step = barSpacing(bars)
      const periodOf = (time: number) => {
        const d = new Date(time * 1000)
        if (step < 86400) return Math.floor(time / 86400)
        if (step < 5 * 86400) return d.getUTCFullYear() * 12 + d.getUTCMonth()
        return d.getUTCFullYear()
      }
      const pv = pivots(bars, periodOf)
      overlay(pv.r2, colors.down, 'R2')
      overlay(pv.r1, colors.down, 'R1')
      overlay(pv.p, colors.text, 'P')
      overlay(pv.s1, colors.up, 'S1')
      overlay(pv.s2, colors.up, 'S2')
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
      const hist = add(chart.addSeries(HistogramSeries, { title: '', priceLineVisible: false, lastValueVisible: false }, pane), 'Hist')
      hist.setData(
        bars.flatMap((b, i) =>
          m.histogram[i] === null
            ? []
            : [{ time: b.time as UTCTimestamp, value: m.histogram[i] as number, color: (m.histogram[i] as number) >= 0 ? `${colors.up}99` : `${colors.down}99` }],
        ),
      )
      add(chart.addSeries(LineSeries, { color: colors.series[0], lineWidth: 1, title: 'MACD', priceFormat }, pane)).setData(line(bars, m.macd))
      add(chart.addSeries(LineSeries, { color: colors.series[1], lineWidth: 1, title: 'Signal', priceFormat }, pane)).setData(line(bars, m.signal))
      pane++
    }
    if (ind.atr.on) {
      add(chart.addSeries(LineSeries, { color: colors.series[2], lineWidth: 1, title: `ATR ${ind.atr.period}`, priceFormat }, pane)).setData(
        line(bars, atr(bars, ind.atr.period)),
      )
      pane++
    }
    if (ind.stochastic?.on) {
      const st = stochastic(bars, ind.stochastic.period, ind.stochastic.smooth, ind.stochastic.d)
      const k = add(chart.addSeries(LineSeries, { color: colors.series[0], lineWidth: 1, title: '%K' }, pane))
      k.setData(line(bars, st.k))
      k.createPriceLine({ price: 80, color: colors.grid, lineStyle: 2, axisLabelVisible: false, title: '' })
      k.createPriceLine({ price: 20, color: colors.grid, lineStyle: 2, axisLabelVisible: false, title: '' })
      add(chart.addSeries(LineSeries, { color: colors.series[1], lineWidth: 1, title: '%D' }, pane)).setData(line(bars, st.d))
      pane++
    }
    if (ind.obv && bars.some((b) => b.volume > 0)) {
      add(
        chart.addSeries(LineSeries, { color: colors.series[4], lineWidth: 1, title: 'OBV', priceFormat: { type: 'volume' } }, pane),
      ).setData(line(bars, obv(bars)))
      pane++
    }
    // Price pane 3x the height of each indicator pane (RSI, MACD, ATR, stochastic, OBV).
    chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 3 : 1))
    extraRef.current = extra
    labelsRef.current = labels
    setReadout(readoutAt(bars, bars.length - 1, extra, labels))

    chart.timeScale().applyOptions({ timeVisible: intraday, secondsVisible: false })
    axisRef.current = new TimeAxis(bars)
    layer.setAxis(axisRef.current)
    main.attachPrimitive(layer)
    drawnRef.current = { key: viewKey, bars, start: set.start, ahead: spare }
    if (kept) chart.timeScale().setVisibleLogicalRange({ from: kept.from + shift, to: kept.to + shift })
    else if (before?.key !== viewKey) navRef.current?.reset()
    navRef.current?.settle()
  }, [set, viewKey, settings.type, settings.indicators, colors, layer, intraday, color])

  // Price axis of the main pane: plain, logarithmic or % from the first visible bar.
  const scale: ChartScale = CHART_SCALES.includes(settings.scale) ? settings.scale : 'auto'
  const steep = useMemo(() => (set ? readsBetterInLog(set.bars.slice(set.start).map((b) => b.close)) : false), [set])
  const dataWindow = tools && (settings.dataWindow ?? true)
  useEffect(() => {
    const mode = {
      auto: steep ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
      linear: PriceScaleMode.Normal,
      log: PriceScaleMode.Logarithmic,
      percent: PriceScaleMode.Percentage,
    }[scale]
    const chart = chartRef.current
    if (!chart) return
    // Only the price pane: RSI, MACD and ATR keep their own values (rebuilt panes can inherit the mode).
    chart.panes().forEach((_, i) =>
      chart.priceScale('right', i).applyOptions({ mode: i === 0 ? mode : PriceScaleMode.Normal }),
    )
  }, [scale, steep, set, settings.type, settings.indicators])

  // Price under the pointer, and the crosshair shared with the other charts when synchronized.
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const move = (param: MouseEventParams<Time>) => {
      const bars = set?.bars
      if (!bars?.length) return
      if (param.time === undefined) {
        setHover(null)
        setReadout(readoutAt(bars, bars.length - 1, extraRef.current, labelsRef.current))
      } else {
        const i = axisRef.current.barIndexAt(param.time as number)
        const prev = i > 0 ? bars[i - 1].close : null
        setHover({ close: bars[i].close, change: prev ? (bars[i].close / prev - 1) * 100 : null })
        setReadout(readoutAt(bars, i, extraRef.current, labelsRef.current, param.seriesData))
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
      nav: () => navRef.current,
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
  const first = bars[set?.start ?? 0]
  const shown = hover ?? (last ? { close: last.close, change: null } : null)
  const periodChange = last && first ? (last.close / first.open - 1) * 100 : null

  return (
    <article className={`trading-chart${tool ? ' drawing' : ''}`}>
      <header className="trading-chart-head">
        <div className="trading-chart-title">
          {color && <span className="swatch" style={{ background: color }} />}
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
        {tools && (
          <div className="trading-toolbar">
            {ownPeriod && <PeriodPicker value={settings} onChange={onSettings} />}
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
              <option value="auto">{t.chartNav.scaleAuto}</option>
              <option value="linear">{t.chart.scaleNormal}</option>
              <option value="log">{t.chart.scaleLog}</option>
              <option value="percent">{t.chart.scalePercent}</option>
            </select>
            <IndicatorMenu value={settings.indicators} onChange={(indicators) => onSettings({ indicators })} />
            <div className="segmented">
              <button
                type="button"
                aria-pressed={dataWindow}
                title={t.chart.dataWindowHint}
                onClick={() => onSettings({ dataWindow: !dataWindow })}
              >
                {t.chart.dataWindow}
              </button>
            </div>
          </div>
        )}
        <div className="trading-chart-actions">
          <ClearDrawings count={drawings.length} label={t.chart.clearOf(symbol)} onClear={() => setDrawings([])} />
          {onToggleExpand && (
            <button
              type="button"
              className="icon-button"
              title={expanded ? t.chart.shrink : tools ? t.chart.expand : t.grid.expandTools}
              aria-label={expanded ? t.chart.shrink : tools ? t.chart.expand : t.grid.expandTools}
              onClick={onToggleExpand}
            >
              {expanded ? '⤡' : '⤢'}
            </button>
          )}
        </div>
      </header>

      <div className="trading-chart-body">
        <div ref={containerRef} className="trading-chart-canvas" tabIndex={0} role="group" aria-label={t.chartNav.help} />
        <ChartControls nav={navRef} moved={moved} />
        {set && dataWindow && readout && <DataWindow readout={readout} intraday={intraday} />}
        {!set && (
          <div className="trading-chart-overlay">
            <Status loading={data.loading} error={data.error} loadingText={t.chart.loading} />
          </div>
        )}
      </div>
    </article>
  )
}

type Readout = { bar: Bar; values: { label: string; value: number; color: string; volume: boolean }[] }

/**
 * The bar `i` and the value of every labelled indicator series at its time: from the crosshair's
 * data when hovering, else looked up in each series (the last bar when the pointer is away).
 */
function readoutAt(
  bars: Bar[],
  i: number,
  extra: ISeriesApi<SeriesType>[],
  labels: Map<ISeriesApi<SeriesType>, string>,
  seriesData?: MouseEventParams<Time>['seriesData'],
): Readout | null {
  const bar = bars[i]
  if (!bar) return null
  const values: Readout['values'] = []
  for (const s of extra) {
    const label = labels.get(s)
    if (!label) continue
    const point = seriesData ? seriesData.get(s) : s.data().findLast((p) => (p.time as number) <= bar.time)
    if (!point || !('value' in point) || (!seriesData && (point.time as number) !== bar.time)) continue
    const { value, color } = point as { value: number; color?: string }
    const options = s.options() as { color?: string; priceFormat?: { type?: string } }
    values.push({
      label,
      value,
      color: color || options.color || 'inherit',
      volume: options.priceFormat?.type === 'volume',
    })
  }
  return { bar, values }
}

const formatValue = (v: number) =>
  v.toLocaleString(currentLocale(), { maximumFractionDigits: priceDecimals(v), minimumFractionDigits: 2 })

/** The data window: date, OHLCV and the indicator values, over the top left of the chart. */
function DataWindow({ readout, intraday }: { readout: Readout; intraday: boolean }) {
  const { bar, values } = readout
  const date = new Date(bar.time * 1000).toLocaleString(currentLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(intraday ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
  const change = bar.open ? (bar.close / bar.open - 1) * 100 : null
  return (
    <div className="data-window" aria-live="off">
      <div className="data-window-bar">
        <span className="muted">{date}</span>
        <span>
          O <b>{formatValue(bar.open)}</b>
        </span>
        <span>
          H <b>{formatValue(bar.high)}</b>
        </span>
        <span>
          L <b>{formatValue(bar.low)}</b>
        </span>
        <span>
          C <b className={trendClass(change)}>{formatValue(bar.close)}</b>
        </span>
        {change != null && <span className={trendClass(change)}>{formatPercent(change)}</span>}
        {bar.volume > 0 && (
          <span>
            V <b>{formatCompact(bar.volume)}</b>
          </span>
        )}
      </div>
      {values.length > 0 && (
        <div className="data-window-values">
          {values.map((v) => (
            <span key={v.label}>
              <i style={{ background: v.color }} />
              {v.label} <b>{v.volume ? formatCompact(v.value) : formatValue(v.value)}</b>
            </span>
          ))}
        </div>
      )}
    </div>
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
  const count = [
    value.sma.on,
    value.ema.on,
    value.bollinger.on,
    value.vwap,
    value.ichimoku.on,
    value.supertrend.on,
    value.pivots,
    value.rsi.on,
    value.macd.on,
    value.atr.on,
    value.stochastic.on,
    value.obv,
  ].filter(Boolean).length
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
        <div className="indicator-row" title={t.chart.ichimokuHint}>
          <label>
            <input type="checkbox" checked={value.ichimoku.on} onChange={(e) => set('ichimoku', { on: e.target.checked })} />
            Ichimoku
          </label>
          <NumberField label={t.chart.tenkan} value={value.ichimoku.tenkan} onChange={(tenkan) => set('ichimoku', { tenkan })} />
          <NumberField label={t.chart.kijun} value={value.ichimoku.kijun} onChange={(kijun) => set('ichimoku', { kijun })} />
          <NumberField label={t.chart.senkou} value={value.ichimoku.senkou} onChange={(senkou) => set('ichimoku', { senkou })} />
        </div>
        <div className="indicator-row" title={t.chart.supertrendHint}>
          <label>
            <input type="checkbox" checked={value.supertrend.on} onChange={(e) => set('supertrend', { on: e.target.checked })} />
            Supertrend
          </label>
          <NumberField label={t.chart.period} value={value.supertrend.period} onChange={(period) => set('supertrend', { period })} />
          <NumberField label={t.chart.multiplier} value={value.supertrend.mult} min={0.5} max={10} step={0.5} onChange={(mult) => set('supertrend', { mult })} />
        </div>
        <label className="indicator-row" title={t.chart.pivotsHint}>
          <input type="checkbox" checked={value.pivots} onChange={(e) => set('pivots', e.target.checked)} />
          {t.chart.pivots}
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
        <div className="indicator-row" title={t.chart.stochasticHint}>
          <label>
            <input type="checkbox" checked={value.stochastic.on} onChange={(e) => set('stochastic', { on: e.target.checked })} />
            {t.chart.stochastic}
          </label>
          <NumberField label={t.chart.period} value={value.stochastic.period} onChange={(period) => set('stochastic', { period })} />
          <NumberField label={t.chart.smoothing} value={value.stochastic.smooth} max={20} onChange={(smooth) => set('stochastic', { smooth })} />
          <NumberField label="%D" value={value.stochastic.d} max={20} onChange={(d) => set('stochastic', { d })} />
        </div>
        <label className="indicator-row" title={t.chart.obvHint}>
          <input type="checkbox" checked={value.obv} onChange={(e) => set('obv', e.target.checked)} />
          OBV
        </label>
      </div>
    </details>
  )
}
