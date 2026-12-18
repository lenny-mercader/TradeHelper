import { CRYPTO_MARKET } from '../countryGroups'
import { formatDate } from '../format'
import { useT } from '../i18n/context'
import { marketStatus, sessionInProgress, type MarketStatus } from '../marketHours'

/** "● Marché ouvert": whether the market trades right now, from its usual hours. */
export function MarketBadge({ status }: { status: MarketStatus | null }) {
  const t = useT()
  if (!status) return null
  return (
    <span className={`market-badge ${status}`} title={status === 'always' ? undefined : t.session.statusHint}>
      <span className="market-dot" aria-hidden="true" />
      {t.session[status]}
    </span>
  )
}

/**
 * Which session a price or a change describes, and whether its market is open now:
 * "● Marché fermé · Clôture du 16 déc. 2026". Without a market (several at once), the date only.
 */
export function SessionInfo({ market, date }: { market?: string | null; date: string | null | undefined }) {
  const t = useT()
  const status = market ? marketStatus(market) : null
  const day = !date
    ? null
    : market === CRYPTO_MARKET
      ? t.session.cryptoDay(formatDate(date))
      : sessionInProgress(market, date)
        ? t.session.live(formatDate(date))
        : t.session.closeOf(formatDate(date))
  return (
    <span className="session-info">
      <MarketBadge status={status} />
      {status && day && <span aria-hidden="true"> · </span>}
      {day}
    </span>
  )
}
