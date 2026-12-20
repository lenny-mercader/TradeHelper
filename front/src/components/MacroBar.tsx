import { useEffect } from 'react'
import { useAuth } from '@clerk/react'
import { Link } from 'react-router'
import { api } from '../api'
import { formatPercent, formatWhen, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import {
  chosenCurrency,
  DISPLAY_CURRENCIES,
  type DisplayCurrency,
  setChosenCurrency,
  setRates,
} from '../hooks/useCurrency'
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

/** Indices, volatility (VIX), rates, currencies and commodities under the menu, for everyone,
 * refreshed every minute (Yahoo, delayed up to ~15 min). Advanced mode adds the display currency
 * and the triggered alerts. */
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
  // Rates of the display currencies, kept for the next visits (amounts are formatted with them).
  const fx = useApi('fx', () => api.fx())
  useEffect(() => {
    if (fx.data) setRates(fx.data)
  }, [fx.data])
  const data = useApi('macro', () => api.macro(), { keepPrevious: true })
  const { reload } = data
  useEffect(() => {
    const id = window.setInterval(reload, 60_000)
    return () => window.clearInterval(id)
  }, [reload])
  if (!data.data?.length) return null
  const names: Record<string, string> = { ...NAMES, ...t.macro.names }
  const latest = data.data.reduce((a, q) => (q.as_of > a ? q.as_of : a), data.data[0].as_of)
  return (
    <div className="macro-bar" role="region" aria-label={t.macro.label}>
      {pro && (
        <select
          className="macro-currency"
          aria-label={t.macro.currency}
          title={t.macro.currencyHint}
          value={chosenCurrency()}
          disabled={!fx.data}
          onChange={(e) => setChosenCurrency(e.target.value as DisplayCurrency)}
        >
          {DISPLAY_CURRENCIES.filter((c) => c === 'EUR' || fx.data?.[c]).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      )}
      <span className="macro-time muted">{t.macro.asOf(formatWhen(latest))}</span>
      {triggered > 0 && (
        <Link to="/profile?tab=alerts" className="macro-alerts">
          {t.alerts.triggeredCount(triggered)}
        </Link>
      )}
      {data.data.map((q) => (
        <span key={q.id} className="macro-item" title={`${q.symbol} · ${formatWhen(q.as_of)}`}>
          <span className="macro-name">{names[q.id] ?? q.symbol}</span>
          <span className="macro-price">{price(q.id, q.price)}</span>
          <span className={trendClass(q.change_percent)}>
            {q.id === 'us10y' ? t.macro.bp(basisPoints(q.price, q.change_percent)) : formatPercent(q.change_percent)}
          </span>
        </span>
      ))}
    </div>
  )
}
