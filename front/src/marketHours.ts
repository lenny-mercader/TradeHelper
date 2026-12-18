/**
 * Whether a stock market is open right now, from its regular hours in its own time zone.
 *
 * Weekends are closed; public holidays are not known here (a page with a live price can tell:
 * no recent trade during "open" hours means a holiday). Lunch breaks (Tokyo, Hong Kong) are
 * ignored. Only New York has a pre-market session worth showing.
 */
import { CRYPTO_MARKET } from './countryGroups'

export type MarketStatus = 'open' | 'closed' | 'pre' | 'always'

type Hours = { tz: string; open: string; close: string; pre?: string }

const EURONEXT: Hours = { tz: 'Europe/Paris', open: '09:00', close: '17:30' }

/** Regular session of the main exchange of each catalogue country (local time). */
const HOURS: Record<string, Hours> = {
  'United States': { tz: 'America/New_York', open: '09:30', close: '16:00', pre: '04:00' },
  Canada: { tz: 'America/Toronto', open: '09:30', close: '16:00' },
  'United Kingdom': { tz: 'Europe/London', open: '08:00', close: '16:30' },
  Ireland: { tz: 'Europe/Dublin', open: '08:00', close: '16:30' },
  France: EURONEXT,
  Netherlands: EURONEXT,
  Belgium: EURONEXT,
  Portugal: { tz: 'Europe/Lisbon', open: '08:00', close: '16:30' },
  Germany: { tz: 'Europe/Berlin', open: '09:00', close: '17:30' },
  Austria: { tz: 'Europe/Vienna', open: '09:00', close: '17:30' },
  Italy: { tz: 'Europe/Rome', open: '09:00', close: '17:30' },
  Spain: { tz: 'Europe/Madrid', open: '09:00', close: '17:30' },
  Switzerland: { tz: 'Europe/Zurich', open: '09:00', close: '17:30' },
  Denmark: { tz: 'Europe/Copenhagen', open: '09:00', close: '17:00' },
  Sweden: { tz: 'Europe/Stockholm', open: '09:00', close: '17:30' },
  Norway: { tz: 'Europe/Oslo', open: '09:00', close: '16:20' },
  Finland: { tz: 'Europe/Helsinki', open: '10:00', close: '18:30' },
  Japan: { tz: 'Asia/Tokyo', open: '09:00', close: '15:30' },
  'Hong Kong': { tz: 'Asia/Hong_Kong', open: '09:30', close: '16:00' },
  'South Korea': { tz: 'Asia/Seoul', open: '09:00', close: '15:30' },
  Taiwan: { tz: 'Asia/Taipei', open: '09:00', close: '13:30' },
  Singapore: { tz: 'Asia/Singapore', open: '09:00', close: '17:00' },
  India: { tz: 'Asia/Kolkata', open: '09:15', close: '15:30' },
  Australia: { tz: 'Australia/Sydney', open: '10:00', close: '16:00' },
}

/** The market of an instrument quoted in this currency (the stock page has no exchange country). */
const CURRENCY_MARKET: Record<string, string> = {
  USD: 'United States',
  CAD: 'Canada',
  GBP: 'United Kingdom',
  EUR: 'France',
  CHF: 'Switzerland',
  DKK: 'Denmark',
  SEK: 'Sweden',
  NOK: 'Norway',
  JPY: 'Japan',
  HKD: 'Hong Kong',
  KRW: 'South Korea',
  TWD: 'Taiwan',
  SGD: 'Singapore',
  INR: 'India',
  AUD: 'Australia',
}

export function marketOfCurrency(currency: string | null | undefined): string | null {
  return (currency && CURRENCY_MARKET[currency]) || null
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))

const partsCache = new Map<string, Intl.DateTimeFormat>()
function localClock(tz: string, now: Date): { weekday: string; minute: number } {
  let f = partsCache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    partsCache.set(tz, f)
  }
  const parts = Object.fromEntries(f.formatToParts(now).map((p) => [p.type, p.value]))
  return { weekday: parts.weekday, minute: Number(parts.hour) * 60 + Number(parts.minute) }
}

/** null for a market whose hours are unknown. */
export function marketStatus(market: string | null | undefined, now: Date = new Date()): MarketStatus | null {
  if (market === CRYPTO_MARKET) return 'always'
  const hours = market ? HOURS[market] : undefined
  if (!hours) return null
  const { weekday, minute } = localClock(hours.tz, now)
  if (weekday === 'Sat' || weekday === 'Sun') return 'closed'
  if (minute >= minutes(hours.open) && minute < minutes(hours.close)) return 'open'
  if (hours.pre && minute >= minutes(hours.pre) && minute < minutes(hours.open)) return 'pre'
  return 'closed'
}

const dayCache = new Map<string, Intl.DateTimeFormat>()

/**
 * Whether a price dated `date` belongs to a session still in progress: its market is open now
 * and it is that day there. Such a price is the latest one, not a close.
 */
export function sessionInProgress(market: string | null | undefined, date: string | null | undefined, now: Date = new Date()): boolean {
  if (!date || market === CRYPTO_MARKET || marketStatus(market, now) !== 'open') return false
  const tz = HOURS[market as string].tz
  let f = dayCache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    dayCache.set(tz, f)
  }
  return f.format(now) === date
}
