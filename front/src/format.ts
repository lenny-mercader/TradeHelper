const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' })

const DASH = '—'

export const formatEur = (n: number | null | undefined) => (n == null ? DASH : eur.format(n))

export function formatLocal(n: number | null | undefined, currency: string | null | undefined) {
  if (n == null) return DASH
  if (!currency) return number.format(n)
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(n)
  } catch {
    return `${number.format(n)} ${currency}`
  }
}

export const formatPercent = (n: number | null | undefined) =>
  n == null ? DASH : `${n > 0 ? '+' : ''}${number.format(n)} %`

export const formatRatio = (n: number | null | undefined) =>
  n == null ? DASH : `${number.format(n)} %`

/** For fields Yahoo gives as a fraction (0.276 = 27.6 %): profit margin, ROE. */
export const formatFractionPercent = (n: number | null | undefined) =>
  n == null ? DASH : `${number.format(n * 100)} %`

/**
 * Compact French amounts, never beyond "Md" (milliard): Intl writes 4.67e12 as "4,67 Bn", where a
 * French "billion" means 10^12 but most readers see the English "bn" (10^9), a thousandfold
 * misreading. So 4.67e12 is "4 670 Md".
 */
export function formatCompact(n: number | null | undefined): string {
  if (n == null) return DASH
  const abs = Math.abs(n)
  const scaled = (value: number, unit: string) =>
    `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2 }).format(value)}\u00a0${unit}`
  if (abs >= 1e9) return scaled(n / 1e9, 'Md')
  if (abs >= 1e6) return scaled(n / 1e6, 'M')
  if (abs >= 1e4) return scaled(n / 1e3, 'k')
  return number.format(n)
}

export const formatVolume = (n: number | null | undefined) => formatCompact(n)

export function formatCompactLocal(n: number | null | undefined, currency: string | null | undefined) {
  if (n == null) return DASH
  const amount = formatCompact(n)
  if (!currency) return amount
  let symbol = currency
  try {
    symbol =
      new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? currency
  } catch {
    // unknown code: keep it as is
  }
  return `${amount}\u00a0${symbol}`
}

export const formatDate = (iso: string | null | undefined) =>
  iso ? date.format(new Date(iso)) : DASH

export const trendClass = (n: number | null | undefined) =>
  n == null || n === 0 ? '' : n > 0 ? 'up' : 'down'

const relative = new Intl.RelativeTimeFormat('fr-FR', { numeric: 'auto' })
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** "il y a 12 min" / "il y a 3 h" for a recent timestamp, falling back to the date beyond a week. */
export function formatRelativeDate(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  if (diff < 0 || diff > 7 * DAY) return formatDate(iso)
  if (diff < HOUR) return relative.format(-Math.round(diff / MINUTE), 'minute')
  if (diff < DAY) return relative.format(-Math.round(diff / HOUR), 'hour')
  return relative.format(-Math.round(diff / DAY), 'day')
}

const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

/** Local time of a timestamp ("15:42"), in the viewer's time zone. */
export const formatTime = (iso: string | null | undefined) => (iso ? time.format(new Date(iso)) : DASH)
