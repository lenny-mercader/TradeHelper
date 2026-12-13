import { type FormEvent, useState } from 'react'
import { api, type OrderSide, type OrderType, type Quote } from '../api'
import { formatEur, formatLocal } from '../format'
import { TYPE_HELP, TYPE_LABEL } from '../trading'

type Props = {
  quote: Quote
  /** Shares currently held (sell side), when known. */
  held?: number
  onPlaced?: () => void
}

/** Paper-trading order form for one stock. Whole shares only; prices in the stock's currency. */
export function OrderForm({ quote, held, onPlaced }: Props) {
  const [side, setSide] = useState<OrderSide>('buy')
  const [type, setType] = useState<OrderType>('market')
  const [quantity, setQuantity] = useState('1')
  const [price, setPrice] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const qty = Number(quantity)
  const validQty = Number.isInteger(qty) && qty >= 1
  const priceValue = Number(price.replace(',', '.'))
  const needsPrice = type !== 'market'
  const validPrice = !needsPrice || (Number.isFinite(priceValue) && priceValue > 0)

  // EUR per unit of local currency, from the last close (an estimate: the fill uses that day's rate).
  const rate = quote.close != null && quote.close_local ? quote.close / quote.close_local : null
  const unitLocal = needsPrice ? priceValue : quote.close_local
  const estimate =
    validQty && validPrice && unitLocal != null && rate != null ? unitLocal * qty * rate : null

  function pickSide(next: OrderSide) {
    setSide(next)
    if (next === 'buy' && type === 'stop') setType('market')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!validQty || !validPrice) return
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      await api.placeOrder({
        symbol: quote.symbol,
        side,
        type,
        quantity: qty,
        price: needsPrice ? priceValue : null,
      })
      setDone(
        `Ordre enregistré : ${side === 'buy' ? 'achat' : 'vente'} de ${qty} ${quote.symbol}. ` +
          'Il s’exécutera sur une prochaine séance : retrouvez-le dans vos ordres en attente.',
      )
      onPlaced?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const types: OrderType[] = side === 'buy' ? ['market', 'limit'] : ['market', 'limit', 'stop']

  return (
    <form className="order-form" onSubmit={submit}>
      <div className="order-form-row">
        <div className="segmented" role="group" aria-label="Sens">
          <button type="button" aria-pressed={side === 'buy'} onClick={() => pickSide('buy')}>
            Acheter
          </button>
          <button type="button" aria-pressed={side === 'sell'} onClick={() => pickSide('sell')}>
            Vendre
          </button>
        </div>
        <div className="segmented" role="group" aria-label="Type d'ordre">
          {types.map((t) => (
            <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}>
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      </div>
      <p className="muted order-help">{TYPE_HELP[type]}</p>

      <div className="order-form-row">
        <label>
          Quantité
          <input
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
        </label>
        {needsPrice && (
          <label>
            {type === 'stop' ? 'Seuil de déclenchement' : 'Prix limite'} ({quote.currency ?? '?'})
            <input
              type="text"
              inputMode="decimal"
              placeholder={quote.close_local != null ? String(quote.close_local) : ''}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
            />
          </label>
        )}
        <button type="submit" disabled={busy || !validQty || !validPrice}>
          {busy ? 'Envoi…' : side === 'buy' ? 'Passer l’ordre d’achat' : 'Passer l’ordre de vente'}
        </button>
      </div>

      <p className="muted order-help">
        Dernier cours : {formatLocal(quote.close_local, quote.currency)} ({formatEur(quote.close)})
        {estimate != null && <> · Montant estimé : {formatEur(estimate)}</>}
        {held != null && side === 'sell' && <> · Tu détiens {held} action(s)</>}
      </p>
      {!validQty && <p className="error">La quantité doit être un nombre entier d’actions.</p>}
      {error && <p className="error">{error}</p>}
      {done && <p className="up">{done}</p>}
    </form>
  )
}
