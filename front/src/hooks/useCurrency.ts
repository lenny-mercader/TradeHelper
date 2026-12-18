import { isProMode } from './useProMode'

/** Pro mode's display currency: amounts are computed in EUR and shown converted at the latest
 * ECB rate (GET /api/market/fx). Both kept in the browser; outside pro mode everything stays EUR. */
export const DISPLAY_CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CAD'] as const
export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number]

const KEY = 'currency'
const RATES_KEY = 'fxRates'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw == null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

let chosen = read<DisplayCurrency>(KEY, 'EUR')
let rates = read<Record<string, number>>(RATES_KEY, {})

export function chosenCurrency(): DisplayCurrency {
  return chosen
}

/** The currency amounts are shown in now, and units of it per euro (1 for EUR). */
export function displayCurrency(): { currency: DisplayCurrency; rate: number } {
  const rate = rates[chosen]
  if (chosen === 'EUR' || !rate || !isProMode()) return { currency: 'EUR', rate: 1 }
  return { currency: chosen, rate }
}

export function setRates(next: Record<string, number>) {
  rates = next
  try {
    localStorage.setItem(RATES_KEY, JSON.stringify(next))
  } catch {
    // Private browsing: kept until the page is reloaded.
  }
}

/** Every amount on the page changes: reloaded rather than re-rendered piece by piece. */
export function setChosenCurrency(currency: DisplayCurrency) {
  chosen = currency
  try {
    localStorage.setItem(KEY, JSON.stringify(currency))
  } catch {
    return
  }
  window.location.reload()
}
