import { useEffect, useRef } from 'react'
import { useAuth } from '@clerk/react'
import { Link } from 'react-router'
import { api } from '../api'
import { formatLocal, formatPercent, formatWhen, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { useProMode } from '../hooks/useProMode'
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'

const NAMES: Record<string, string> = {
  sp500: 'S&P 500',
  nasdaq: 'Nasdaq',
  cac40: 'CAC 40',
  stoxx50: 'Euro Stoxx 50',
  nikkei: 'Nikkei 225',
  vix: 'VIX',
  eurusd: 'EUR/USD',
  bitcoin: 'Bitcoin',
}

function price(id: string, value: number) {
  const digits = id === 'eurusd' ? 4 : id === 'us10y' || id === 'vix' ? 2 : value >= 1000 ? 0 : 2
  const text = value.toLocaleString(intlTag(), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  if (id === 'us10y') return `${text} %`
  if (id === 'gold' || id === 'oil' || id === 'bitcoin') return `${text} $`
  return text
}

/** A rate's move in basis points (0.01 point), from its level and its change in percent. */
function basisPoints(rate: number, changePercent: number | null): number | null {
  if (changePercent == null) return null
  const previous = rate / (1 + changePercent / 100)
  return Math.round((rate - previous) * 1000) / 10
}

/** The markets under the menu, for everyone, refreshed every minute (Yahoo, delayed up to ~15 min):
 * indices, rates, currencies and commodities, and among them popular stocks, ETFs and
 * cryptocurrencies the server draws again every few minutes. Each one opens its page, an index the
 * page of an ETF that follows it. Advanced mode adds the triggered alerts. */
export function MacroBar() {
  const pro = useProMode()
  return <Bar pro={pro} />
}

function Bar({ pro }: { pro: boolean }) {
  const t = useT()
  const { isSignedIn, userId } = useAuth()
  // Triggered price alerts, checked every 5 minutes (the server checks them when listed).
  const alerts = useApi(pro && isSignedIn ? `alerts-bar-${userId}` : null, () => api.alerts(), { keepPrevious: true })
  const reloadAlerts = alerts.reload
  useEffect(() => {
    const id = window.setInterval(reloadAlerts, 300_000)
    return () => window.clearInterval(id)
  }, [reloadAlerts])
  const triggered = alerts.data?.filter((a) => a.triggered_on).length ?? 0
  const bar = useRef<HTMLDivElement>(null)
  const data = useApi('macro', () => api.macro(), { keepPrevious: true })
  const { reload } = data
  useEffect(() => {
    // Not while someone points at the bar: what they are about to click must not change.
    const id = window.setInterval(() => {
      if (!bar.current?.matches(':hover, :focus-within')) reload()
    }, 60_000)
    return () => window.clearInterval(id)
  }, [reload])
  if (!data.data?.length) return null
  const names: Record<string, string> = { ...NAMES, ...t.macro.names }
  const latest = data.data.reduce((a, q) => (q.as_of > a ? q.as_of : a), data.data[0].as_of)
  return (
    <div ref={bar} className="macro-bar" role="region" aria-label={t.macro.label}>
      <span className="macro-time muted">{t.macro.asOf(formatWhen(latest))}</span>
      {triggered > 0 && (
        <Link to="/profile?tab=alerts" className="macro-alerts">
          {t.alerts.triggeredCount(triggered)}
        </Link>
      )}
      {data.data.map((q) => {
        const name = q.label ?? names[q.id] ?? q.symbol
        const opens = q.kind === 'index' ? t.macro.opensEtf(q.opens) : (q.name ?? name)
        return (
          <Link
            key={q.id}
            to={`/stock/${encodeURIComponent(q.opens)}`}
            className="macro-item"
            title={`${opens} · ${formatWhen(q.as_of)}`}
          >
            <span className="macro-name">{name}</span>
            <span className="macro-price">{q.label ? formatLocal(q.price, q.currency) : price(q.id, q.price)}</span>
            <span className={trendClass(q.change_percent)}>
              {q.id === 'us10y' ? t.macro.bp(basisPoints(q.price, q.change_percent)) : formatPercent(q.change_percent)}
            </span>
          </Link>
        )
      })}
    </div>
  )
}
