import { type FormEvent, useState } from 'react'
import { useAuth } from '@clerk/react'
import { type AlertDirection, api, type Quote } from '../api'
import { useApi } from '../hooks/useApi'
import { useProMode } from '../hooks/useProMode'
import { useT } from '../i18n/context'
import { AlertList } from './AlertList'

/** Pro mode, on a stock page: set a price alert and see this stock's alerts. */
export function AlertPanel({ quote }: { quote: Quote }) {
  const pro = useProMode()
  const { isSignedIn, userId } = useAuth()
  if (!pro || !isSignedIn) return null
  return <Panel quote={quote} userId={userId ?? ''} />
}

function Panel({ quote, userId }: { quote: Quote; userId: string }) {
  const t = useT()
  const a = t.alerts
  const all = useApi(`alerts-${userId}`, () => api.alerts())
  const [direction, setDirection] = useState<AlertDirection>('above')
  const [price, setPrice] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const value = Number(price.replace(',', '.'))
  const valid = Number.isFinite(value) && value > 0
  const mine = all.data?.filter((al) => al.symbol === quote.symbol) ?? []

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!valid) return
    setBusy(true)
    setError(null)
    try {
      await api.createAlert({ symbol: quote.symbol, direction, price: value })
      setPrice('')
      all.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel alert-panel">
      <h2>{a.title}</h2>
      <form className="order-form" onSubmit={submit}>
        <div className="order-form-row">
        <div className="segmented" role="group" aria-label={a.directionLabel}>
          {(['above', 'below'] as const).map((d) => (
            <button key={d} type="button" aria-pressed={direction === d} onClick={() => setDirection(d)}>
              {d === 'above' ? a.above : a.below}
            </button>
          ))}
        </div>
        <label className="alert-price">
          {a.price(quote.currency ?? '?')}
          <input
            type="text"
            inputMode="decimal"
            placeholder={quote.close_local != null ? String(quote.close_local) : ''}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
        </label>
        <button type="submit" disabled={busy || !valid}>
          {a.create}
        </button>
        </div>
      </form>
      {error && <p className="error">{error}</p>}
      <AlertList alerts={mine} onChange={all.reload} showSymbol={false} />
      <p className="muted small">{a.how}</p>
    </section>
  )
}
