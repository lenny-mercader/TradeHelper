import { useState, type FormEvent } from 'react'
import { api, realApi, type Quote, type RealTradeKind } from '../api'
import { useApi } from '../hooks/useApi'
import { useT } from '../i18n/context'
import { SearchBox } from './SearchBox'
import { Status } from './Status'

const TRADE_KINDS: RealTradeKind[] = ['buy', 'sell', 'dividend', 'bonus']

const today = () => new Date().toISOString().slice(0, 10)
const num = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(',', '.')))

/** Records a trade made at the broker in one of the real accounts. With `fixed`, for that stock
 * only (stock page); otherwise a search picks it (Portfolio page). `initial` prefills quantity/price. */
export function RealTradeForm({
  accounts,
  defaultAccount,
  onSaved,
  fixed,
  initial,
}: {
  accounts: { id: number; name: string }[]
  defaultAccount: number
  onSaved: () => void
  fixed?: Quote
  initial?: { quantity?: string; price?: string }
}) {
  const t = useT()
  const [symbol, setSymbol] = useState<string | null>(null)
  const quote = useApi(fixed ? null : symbol, () => api.instrument(symbol!))
  const q = fixed ?? quote.data
  const [account, setAccount] = useState(defaultAccount)
  const [kind, setKind] = useState<RealTradeKind>('buy')
  const [date, setDate] = useState(today)
  const [quantity, setQuantity] = useState(initial?.quantity ?? '')
  const [price, setPrice] = useState(initial?.price ?? '')
  const [amount, setAmount] = useState('')
  const [fee, setFee] = useState('')
  const [tax, setTax] = useState('')
  const [stop, setStop] = useState('')
  const [target, setTarget] = useState('')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const traded = kind === 'buy' || kind === 'sell'

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!q) return
    setBusy(true)
    setMessage(null)
    try {
      await realApi.addTrade(account, {
        symbol: q.symbol,
        kind,
        date,
        quantity: num(quantity),
        price: traded ? num(price) : undefined,
        amount: traded ? undefined : num(amount),
        fee: num(fee),
        tax: num(tax),
        stop: kind === 'buy' ? num(stop) : undefined,
        target: kind === 'buy' ? num(target) : undefined,
        note: note.trim() || undefined,
      })
      setMessage({ ok: true, text: t.real.saved })
      setQuantity('')
      setPrice('')
      setAmount('')
      setFee('')
      setTax('')
      setStop('')
      setTarget('')
      setNote('')
      onSaved()
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : t.real.failed })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      {!fixed && (
        <>
          <SearchBox placeholder={t.real.search} onSelect={(r) => setSymbol(r.symbol)} />
          <Status loading={quote.loading} error={quote.error} />
        </>
      )}
      {q && (
        <form className="real-trade-form" onSubmit={submit}>
          {!fixed && (
            <h3 className="order-title">
              {q.symbol} <span className="muted">{q.name ?? ''}</span>
            </h3>
          )}
          <div className="segmented trade-kinds" role="group" aria-label={t.real.operation}>
            {TRADE_KINDS.map((k) => (
              <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
                {t.real.tradeKinds[k]}
              </button>
            ))}
          </div>
          <div className="form-grid">
            {accounts.length > 1 && (
              <label>
                {t.real.account}
                <select value={account} onChange={(e) => setAccount(Number(e.target.value))}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {t.real.date}
              <input type="date" value={date} max={today()} required onChange={(e) => setDate(e.target.value)} />
            </label>
            {kind !== 'dividend' && (
              <label>
                {t.real.quantity}
                <input inputMode="decimal" value={quantity} required={traded} onChange={(e) => setQuantity(e.target.value)} />
              </label>
            )}
            {traded ? (
              <label>
                {t.real.price(q.currency ?? 'EUR')}
                <input inputMode="decimal" value={price} required onChange={(e) => setPrice(e.target.value)} />
              </label>
            ) : (
              <label>
                {kind === 'dividend' ? t.real.amountDividend : t.real.amountBonus}
                <input inputMode="decimal" value={amount} required onChange={(e) => setAmount(e.target.value)} />
              </label>
            )}
            {kind !== 'bonus' && (
              <label>
                {t.real.fee}
                <input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} />
              </label>
            )}
            {kind !== 'bonus' && (
              <label>
                {t.real.tax}
                <input inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} />
              </label>
            )}
          </div>
          {kind === 'buy' && (
            <fieldset className="form-grid trade-plan">
              <legend>{t.real.planTitle}</legend>
              <label>
                {t.real.planStop(q.currency ?? 'EUR')}
                <input inputMode="decimal" value={stop} onChange={(e) => setStop(e.target.value)} />
              </label>
              <label>
                {t.real.planTarget(q.currency ?? 'EUR')}
                <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
              </label>
            </fieldset>
          )}
          <label className="trade-note">
            {kind === 'buy' ? t.real.planReason : t.real.noteLabel}
            <textarea rows={2} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button type="submit" disabled={busy}>
            {t.real.save}
          </button>
          {message && (
            <p className={`status ${message.ok ? 'status-ok' : 'status-error'}`} role={message.ok ? 'status' : 'alert'}>
              {message.text}
            </p>
          )}
        </form>
      )}
    </div>
  )
}
