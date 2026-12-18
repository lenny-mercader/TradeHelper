import { useState } from 'react'
import { Link } from 'react-router'
import { api, type PriceAlert } from '../api'
import { formatDate, formatLocal } from '../format'
import { useT } from '../i18n/context'

/** Price alerts with their state; a triggered one is highlighted. */
export function AlertList({
  alerts,
  onChange,
  showSymbol = true,
}: {
  alerts: PriceAlert[]
  onChange: () => void
  showSymbol?: boolean
}) {
  const t = useT()
  const a = t.alerts
  const [error, setError] = useState<string | null>(null)
  if (alerts.length === 0) return <p className="muted">{a.none}</p>

  async function remove(id: number) {
    setError(null)
    try {
      await api.deleteAlert(id)
      onChange()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <>
      {error && <p className="error">{error}</p>}
      <ul className="alert-list">
        {alerts.map((al) => (
          <li key={al.id} className={al.triggered_on ? 'triggered' : undefined}>
            <span>
              {showSymbol && (
                <>
                  <Link to={`/stock/${encodeURIComponent(al.symbol)}`}>{al.symbol}</Link>{' '}
                </>
              )}
              {al.direction === 'above' ? a.above : a.below} {formatLocal(al.price, al.currency)}
            </span>
            <span className="muted small">
              {al.triggered_on ? a.triggeredOn(formatDate(al.triggered_on)) : a.waiting}
            </span>
            <button type="button" className="link" aria-label={a.deleteLabel(al.symbol)} onClick={() => remove(al.id)}>
              {a.delete}
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
