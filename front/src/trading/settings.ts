import type { Step, Timeframe } from './bars'

/** Per stock in the trading grid, saved in this browser (see ChartGrid). */
export type ChartType = 'candles' | 'heikin' | 'bars' | 'line' | 'area'

/** Price axis: plain prices, a logarithmic scale (equal % moves look equal) or % from the first visible bar. */
export type ChartScale = 'auto' | 'linear' | 'log' | 'percent'
/** Auto: logarithmic when prices grew tenfold over the period. Any other value (older visits) too. */
export const CHART_SCALES: ChartScale[] = ['auto', 'linear', 'log', 'percent']

export type Indicators = {
  volume: boolean
  sma: { on: boolean; period: number }
  ema: { on: boolean; period: number }
  bollinger: { on: boolean; period: number; mult: number }
  rsi: { on: boolean; period: number }
  macd: { on: boolean; fast: number; slow: number; signal: number }
  atr: { on: boolean; period: number }
  vwap: boolean
  stochastic: { on: boolean; period: number; smooth: number; d: number }
  obv: boolean
  ichimoku: { on: boolean; tenkan: number; kijun: number; senkou: number }
  supertrend: { on: boolean; period: number; mult: number }
  pivots: boolean
}

export type ChartSettings = {
  type: ChartType
  scale: ChartScale
  timeframe: Timeframe
  /** Bar length chosen per period (the period's default when missing). */
  steps?: Partial<Record<Timeframe, Step>>
  indicators: Indicators
  /** The data window: the bar and indicator values under the cursor (the last bar otherwise). */
  dataWindow: boolean
}

export const DEFAULT_SETTINGS: ChartSettings = {
  type: 'candles',
  scale: 'auto',
  timeframe: '1Y',
  dataWindow: true,
  indicators: {
    volume: true,
    sma: { on: false, period: 50 },
    ema: { on: false, period: 20 },
    bollinger: { on: false, period: 20, mult: 2 },
    rsi: { on: false, period: 14 },
    macd: { on: false, fast: 12, slow: 26, signal: 9 },
    atr: { on: false, period: 14 },
    vwap: false,
    stochastic: { on: false, period: 14, smooth: 3, d: 3 },
    obv: false,
    ichimoku: { on: false, tenkan: 9, kijun: 26, senkou: 52 },
    supertrend: { on: false, period: 10, mult: 3 },
    pivots: false,
  },
}

