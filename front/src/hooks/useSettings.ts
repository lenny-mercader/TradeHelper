/** Site settings kept in the browser (the settings page): theme, prices and chart defaults. */
/** The first theme matches index.html for first paint. Keep old keys: "plain" is Ébène, "dark" is Burgundy. */
export const THEMES = ['night', 'estampe', 'plain', 'light', 'big-board', 'dark', 'blueprint', 'after-hours'] as const
export type Theme = (typeof THEMES)[number]
export const CHART_RANGES = ['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'MAX'] as const
export type ChartRangeId = (typeof CHART_RANGES)[number]
export type ChartView = 'line' | 'candles'

const THEME_KEY = 'theme'
const RANGE_KEY = 'priceChart.range'
export const VIEW_KEY = 'priceChart.view'
const PRICE_KEY = 'priceMode'

function get(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function put(key: string, value: string | null) {
  try {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Private browsing: lasts until the page is reloaded.
  }
}

export function storedTheme(): Theme {
  const v = get(THEME_KEY)
  return THEMES.find((theme) => theme === v) ?? THEMES[0]
}

function applyTheme(theme: Theme) {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = theme
}

export function setTheme(theme: Theme) {
  put(THEME_KEY, theme)
  applyTheme(theme)
}

applyTheme(storedTheme())

export function storedRange(): ChartRangeId {
  const v = get(RANGE_KEY)
  return (CHART_RANGES as readonly string[]).includes(v ?? '') ? (v as ChartRangeId) : '1Y'
}

export const setDefaultRange = (range: ChartRangeId) => put(RANGE_KEY, range)

/** null: not chosen yet (line, or candlesticks in pro mode). */
export function storedView(): ChartView | null {
  const v = get(VIEW_KEY)
  return v === 'line' || v === 'candles' ? v : null
}

export const setDefaultView = (view: ChartView) => put(VIEW_KEY, view)

/** Which price the site shows while a market is open: the delayed price of the session in progress
 * (default), or the last close. Once it is closed, both are its official close. */
export type PriceMode = 'live' | 'close'
export const PRICE_MODES: PriceMode[] = ['live', 'close']

export const storedPriceMode = (): PriceMode => (get(PRICE_KEY) === 'close' ? 'close' : 'live')

export const setPriceMode = (mode: PriceMode) => put(PRICE_KEY, mode === 'live' ? null : mode)
