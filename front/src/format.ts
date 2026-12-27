import { displayCurrency } from './hooks/useCurrency'
import { currentLocale, intlTag } from './i18n/locale'

/**
 * Number and date formatting in the site's language (see i18n/locale). Formatters are cached
 * per language: building an Intl formatter is costly and these run for every table cell.
 */
const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat | Intl.RelativeTimeFormat>()

function cached<T extends Intl.NumberFormat | Intl.DateTimeFormat | Intl.RelativeTimeFormat>(
  name: string,
  make: (tag: string) => T,
): T {
  const tag = intlTag()
  const key = `${tag}|${name}`
  let f = cache.get(key) as T | undefined
  if (!f) {
    f = make(tag)
    cache.set(key, f)
  }
  return f
}

const money = (currency: string) =>
  cached(`money:${currency}`, (tag) => new Intl.NumberFormat(tag, { style: 'currency', currency }))
const number = () => cached('number', (tag) => new Intl.NumberFormat(tag, { maximumFractionDigits: 2 }))
const date = () => cached('date', (tag) => new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeZone: 'UTC' }))

const DASH = '—'

/** Space before "%": French and Russian typography put one, English, Spanish and Chinese don't. */
const percentSign = () => (['fr', 'ru'].includes(currentLocale()) ? ' %' : '%')

/** Below 0.10, cents would read 0,00 for coins worth a fraction of a cent: 4 significant digits. */
const isTiny = (n: number) => n !== 0 && Math.abs(n) < 0.1
const tiny = (currency: string) =>
  cached(`tiny:${currency}`, (tag) =>
    new Intl.NumberFormat(tag, { style: 'currency', currency, maximumSignificantDigits: 4 }),
  )

/** An amount in EUR, shown in the display currency (see useCurrency). */
export function formatEur(n: number | null | undefined) {
  if (n == null) return DASH
  const { currency, rate } = displayCurrency()
  const v = n * rate
  return isTiny(v) ? tiny(currency).format(v) : money(currency).format(v)
}

/** The amount a page opens on. A theme may set it on flaps, one per figure: every space is a full one there
 * (French separates thousands with a narrow space, which also turns letter-spacing off in Chrome). */
export const formatHeadline = (n: number | null | undefined) => formatEur(n).replace(/\u202f/g, '\u00a0')

/** Plain number in the site's language ("1 234,5" / "1,234.5"). */
export const formatNumber = (n: number | null | undefined) => (n == null ? DASH : number().format(n))

/** Share counts after a split can be fractional: up to 4 decimals. */
export const formatFraction = (n: number | null | undefined) =>
  n == null ? DASH : cached('fraction', (tag) => new Intl.NumberFormat(tag, { maximumFractionDigits: 4 })).format(n)

/** Order and holding quantities: whole shares, or coins down to 8 decimals (0,00012345). */
export const formatQuantity = (n: number | null | undefined) =>
  n == null ? DASH : cached('quantity', (tag) => new Intl.NumberFormat(tag, { maximumFractionDigits: 8 })).format(n)

export function formatLocal(n: number | null | undefined, currency: string | null | undefined) {
  if (n == null) return DASH
  if (!currency) return number().format(n)
  try {
    if (isTiny(n)) return tiny(currency).format(n)
    return cached(`cur:${currency}`, (tag) => new Intl.NumberFormat(tag, { style: 'currency', currency })).format(n)
  } catch {
    return `${number().format(n)} ${currency}`
  }
}

const percent = () =>
  cached('percent', (tag) => new Intl.NumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }))

/** Signed, always 2 decimals: "+2,81 %", "0,00 %" (never "-0 %"). */
export function formatPercent(n: number | null | undefined) {
  if (n == null) return DASH
  const rounded = Math.round(n * 100) / 100 || 0 // `|| 0`: -0 becomes 0
  return `${rounded > 0 ? '+' : ''}${percent().format(rounded)}${percentSign()}`
}

export const formatRatio = (n: number | null | undefined) =>
  n == null ? DASH : `${number().format(n)}${percentSign()}`

/** For fields Yahoo gives as a fraction (0.276 = 27.6 %): profit margin, ROE. */
export const formatFractionPercent = (n: number | null | undefined) =>
  n == null ? DASH : `${number().format(n * 100)}${percentSign()}`

/**
 * Compact amounts ("4,67 Md", "4.67T", "4,67 трлн", "4.67万亿").
 *
 * French is capped at "Md" (milliard): Intl writes 4.67e12 as "4,67 Bn", where a French
 * "billion" means 10^12 but most readers see the English "bn" (10^9), a thousandfold misreading.
 * So in French 4.67e12 is "4 670 Md". The other languages use Intl's own units, which their
 * readers read correctly (T, трлн, 万亿, and Spanish "mil M" / "B" for billón).
 */
export function formatCompact(n: number | null | undefined): string {
  if (n == null) return DASH
  if (currentLocale() !== 'fr') {
    return cached('compact', (tag) => new Intl.NumberFormat(tag, { notation: 'compact', maximumSignificantDigits: 3 })).format(n)
  }
  const abs = Math.abs(n)
  const scaled = (value: number, unit: string) =>
    `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2 }).format(value)} ${unit}`
  if (abs >= 1e9) return scaled(n / 1e9, 'Md')
  if (abs >= 1e6) return scaled(n / 1e6, 'M')
  if (abs >= 1e4) return scaled(n / 1e3, 'k')
  return number().format(n)
}

export const formatVolume = (n: number | null | undefined) => formatCompact(n)

export function formatCompactLocal(n: number | null | undefined, currency: string | null | undefined) {
  if (n == null) return DASH
  const amount = formatCompact(n)
  if (!currency) return amount
  let symbol = currency
  try {
    symbol =
      cached(`cur:${currency}`, (tag) => new Intl.NumberFormat(tag, { style: 'currency', currency }))
        .formatToParts(0)
        .find((p) => p.type === 'currency')?.value ?? currency
  } catch {
    // unknown code: keep it as is
  }
  return `${amount} ${symbol}`
}

/** A large amount in EUR (market cap), shown in the display currency. */
export function formatCompactEur(n: number | null | undefined) {
  const { currency, rate } = displayCurrency()
  return formatCompactLocal(n == null ? n : n * rate, currency)
}

export const formatDate = (iso: string | null | undefined) =>
  iso ? date().format(new Date(iso)) : DASH

export const trendClass = (n: number | null | undefined) =>
  n == null || n === 0 ? '' : n > 0 ? 'up' : 'down'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** "il y a 12 min" / "3 hours ago" for a recent timestamp, falling back to the date beyond a week. */
export function formatRelativeDate(iso: string) {
  const relative = cached('relative', (tag) => new Intl.RelativeTimeFormat(tag, { numeric: 'auto' }))
  const diff = Date.now() - new Date(iso).getTime()
  if (diff < 0 || diff > 7 * DAY) return formatDate(iso)
  if (diff < HOUR) return relative.format(-Math.round(diff / MINUTE), 'minute')
  if (diff < DAY) return relative.format(-Math.round(diff / HOUR), 'hour')
  return relative.format(-Math.round(diff / DAY), 'day')
}

/** Local time of a timestamp ("15:42"), in the viewer's time zone. */
export const formatTime = (iso: string | null | undefined) =>
  iso ? cached('time', (tag) => new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit' })).format(new Date(iso)) : DASH

/** The date most of these figures describe (each market has its own sessions); null if none. */
export function mostCommonDate(dates: (string | null | undefined)[]): string | null {
  const counts = new Map<string, number>()
  for (const d of dates) if (d) counts.set(d, (counts.get(d) ?? 0) + 1)
  let best: string | null = null
  for (const [d, n] of counts) if (best === null || n > (counts.get(best) ?? 0)) best = d
  return best
}

/** "16:48" today, "ven. 18 déc., 22:00" another day: a time alone is misleading at weekends. */
export function formatWhen(iso: string | null | undefined) {
  if (!iso) return DASH
  const when = new Date(iso)
  if (when.toDateString() === new Date().toDateString()) return formatTime(iso)
  return cached('when', (tag) =>
    new Intl.DateTimeFormat(tag, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
  ).format(when)
}
