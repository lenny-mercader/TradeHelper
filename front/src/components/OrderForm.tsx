import { type FormEvent, useState } from 'react'
import { api, type OrderSide, type OrderType, type Quote } from '../api'
import { formatEur, formatLocal, formatQuantity } from '../format'
import { useT } from '../i18n/context'
import { useProMode } from '../hooks/useProMode'
import { Term } from './Term'

/** The server's simulated brokerage fee (services/trading.py fee_for), for the estimate. */
function estimatedFee(amount: number, fractional: boolean) {
  return fractional ? amount * 0.0025 : Math.max(amount * 0.001, 1)
}

type Props = {
  quote: Quote
  /** Shares currently held (negative: sold short), when known. */
  held?: number
  /** Which of the simulator's portfolios (null: the first one). */
  portfolio?: number | null
  onPlaced?: () => void
}

/** Paper-trading order form for one stock or coin: whole shares, or coins down to 8 decimals
 * (the server checks the same rules); prices in the instrument's currency. */
export function OrderForm({ quote, held, portfolio = null, onPlaced }: Props) {
  const t = useT()
  const pro = useProMode()
  const [side, setSide] = useState<OrderSide>('buy')
  const [type, setType] = useState<OrderType>('market')
  const fractional = quote.type === 'CRYPTOCURRENCY'
  const [quantity, setQuantity] = useState(fractional ? '' : '1')
  const [price, setPrice] = useState('')
  const [note, setNote] = useState('')
  // A buy's exits (optional), in the instrument's currency.
  const [stop, setStop] = useState('')
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const qty = Number(quantity.trim().replace(',', '.'))
  const decimals = (quantity.trim().split(/[.,]/)[1] ?? '').length
  const validQty = fractional
    ? Number.isFinite(qty) && qty > 0 && decimals <= 8
    : Number.isInteger(qty) && qty >= 1
  const priceValue = Number(price.replace(',', '.'))
  const needsPrice = type !== 'market'
  const validPrice = !needsPrice || (Number.isFinite(priceValue) && priceValue > 0)
  const exitValue = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')))
  const stopValue = side === 'buy' ? exitValue(stop) : null
  const targetValue = side === 'buy' ? exitValue(target) : null
  const validExits = [stopValue, targetValue].every((v) => v == null || (Number.isFinite(v) && v > 0))

  // EUR per unit of local currency, from the last close (an estimate: the fill uses that day's rate).
  const rate = quote.close != null && quote.close_local ? quote.close / quote.close_local : null
  const unitLocal = needsPrice ? priceValue : quote.close_local
  const estimate =
    validQty && validPrice && unitLocal != null && rate != null ? unitLocal * qty * rate : null

  function pickSide(next: OrderSide) {
    setSide(next)
    if ((next === 'buy' || next === 'short') && type === 'stop') setType('market')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!validQty || !validPrice || !validExits) return
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      await api.placeOrder(
        {
          symbol: quote.symbol,
          side,
          type,
          quantity: qty,
          price: needsPrice ? priceValue : null,
          note: note.trim() || null,
          stop_loss: stopValue,
          take_profit: targetValue,
        },
        portfolio,
      )
      setNote('')
      setStop('')
      setTarget('')
      setDone(t.order.placed(side, formatQuantity(qty), quote.symbol))
      onPlaced?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  // Stop orders limit a loss: selling what is held, or buying back what was sold short.
  const types: OrderType[] = side === 'buy' || side === 'short' ? ['market', 'limit'] : ['market', 'limit', 'stop']
  // Pro mode: short selling, stocks only.
  const sides: OrderSide[] = pro && !fractional ? ['buy', 'sell', 'short', 'cover'] : ['buy', 'sell']
  const submitLabel = {
    buy: t.order.submitBuy,
    sell: t.order.submitSell,
    short: t.order.submitShort,
    cover: t.order.submitCover,
  }[side]

  return (
    <form className="order-form" onSubmit={submit}>
      <div className="order-form-row">
        <div className="segmented" role="group" aria-label={t.order.sideLabel}>
          {sides.map((id) => (
            <button key={id} type="button" aria-pressed={side === id} onClick={() => pickSide(id)}>
              {t.order[id]}
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label={t.order.typeLabel}>
          {types.map((id) => (
            <button key={id} type="button" aria-pressed={type === id} onClick={() => setType(id)}>
              {t.trading.type[id]}
            </button>
          ))}
        </div>
      </div>
      {side === 'short' && <p className="muted order-help">{t.order.shortHelp}</p>}
      <p className="muted order-help beginner-only">
        {side === 'sell' && type === 'limit' ? (
          <>
            <Term id="takeProfit" /> — {t.order.takeProfitHelp}
          </>
        ) : (
          t.trading.typeHelp[type]
        )}
      </p>

      <div className="order-form-row">
        <label>
          {t.order.quantity}
          {/* Coins: a text field, so "0,5" with a comma works in every browser. */}
          <input
            {...(fractional
              ? { type: 'text', inputMode: 'decimal' as const, placeholder: '0,01' }
              : { type: 'number', min: 1, step: 1, inputMode: 'numeric' as const })}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
        </label>
        {needsPrice && (
          <label>
            {type === 'stop' ? t.order.stopPrice : t.order.limitPrice} ({quote.currency ?? '?'})
            <input
              type="text"
              inputMode="decimal"
              placeholder={quote.close_local != null ? String(Number(quote.close_local.toPrecision(6))) : ''}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
            />
          </label>
        )}
        {side === 'buy' && (
          <>
            <label>
              {t.order.exitStop} ({quote.currency ?? '?'})
              <input
                type="text"
                inputMode="decimal"
                placeholder={t.order.optional}
                value={stop}
                onChange={(e) => setStop(e.target.value)}
              />
            </label>
            <label>
              {t.order.exitTarget} ({quote.currency ?? '?'})
              <input
                type="text"
                inputMode="decimal"
                placeholder={t.order.optional}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
          </>
        )}
        <label className="order-note">
          {t.order.note}
          <textarea
            rows={2}
            maxLength={280}
            placeholder={t.order.notePlaceholder}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <button type="submit" disabled={busy || !validQty || !validPrice || !validExits}>
          {busy ? t.order.sending : submitLabel}
        </button>
      </div>

      <p className="muted order-help">
        {t.order.lastPrice(formatLocal(quote.close_local, quote.currency), formatEur(quote.close))}
        {estimate != null && (
          <>
            {' · '}
            {t.order.estimate(formatEur(estimate))}
            {' · '}
            <Term id="fees">{t.order.fees(formatEur(estimatedFee(estimate, fractional)))}</Term>
          </>
        )}
        {held != null && held < 0 && side === 'cover' && (
          <>
            {' · '}
            {t.order.toCover(-held)}
          </>
        )}
        {held != null && held > 0 && side === 'sell' && (
          <>
            {' · '}
            {fractional
              ? t.order.heldUnits(formatQuantity(held), quote.symbol)
              : t.order.held(Math.floor(held))}
          </>
        )}
      </p>
      {side === 'buy' && (stop || target) && <p className="muted order-help beginner-only">{t.order.exitsHelp}</p>}
      {!validQty && quantity.trim() !== '' && (
        <p className="error">{fractional ? t.order.fractionRule : t.order.wholeShares}</p>
      )}
      {error && <p className="error">{error}</p>}
      {done && <p className="up">{done}</p>}
    </form>
  )
}
