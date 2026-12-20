import { useState } from 'react'
import type { Quote } from '../api'
import { formatEur, formatLocal, formatNumber, formatRatio } from '../format'
import { useStoredState } from '../hooks/useStoredState'
import { useT } from '../i18n/context'
import { sizePosition } from '../trading/sizing'

/** Capital and risk per trade are the user's rules: remembered for every stock. */
const DEFAULTS = { capital: '10000', risk: '1' }

const num = (v: string) => {
  const n = Number(v.replace(',', '.').replace(/\s/g, ''))
  return Number.isFinite(n) && n > 0 ? n : null
}

export function PositionSizer({ quote }: { quote: Quote }) {
  const t = useT()
  const [rules, setRules] = useStoredState('tradehelper:sizer', DEFAULTS)
  const price = quote.close_local ?? quote.close
  const [entry, setEntry] = useState(price != null ? String(Math.round(price * 100) / 100) : '')
  const [stop, setStop] = useState('')
  const [target, setTarget] = useState('')
  const [open, setOpen] = useState(false)
  const currency = quote.close_local != null ? (quote.currency ?? 'EUR') : 'EUR'
  // EUR per unit of the stock's currency, from the two prices of the same quote.
  const eurPerUnit = quote.close != null && quote.close_local ? quote.close / quote.close_local : 1

  const capital = num(rules.capital)
  const risk = num(rules.risk)
  const e = num(entry)
  const s = num(stop)
  const sizing =
    capital && risk && e && s ? sizePosition(capital, risk, e, s, num(target), eurPerUnit) : null

  return (
    <section className="panel position-sizer">
      <div className="panel-head">
        <h2>{t.sizer.title}</h2>
        <button type="button" className="link" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t.sizer.close : t.sizer.open}
        </button>
      </div>
      {open && (
        <>
          <p className="muted small">{t.sizer.intro}</p>
          <div className="form-grid">
            <label>
              {t.sizer.capital}
              <input inputMode="decimal" value={rules.capital} onChange={(ev) => setRules({ capital: ev.target.value })} />
            </label>
            <label>
              {t.sizer.risk}
              <input inputMode="decimal" value={rules.risk} onChange={(ev) => setRules({ risk: ev.target.value })} />
            </label>
            <label>
              {t.sizer.entry(currency)}
              <input inputMode="decimal" value={entry} onChange={(ev) => setEntry(ev.target.value)} />
            </label>
            <label>
              {t.sizer.stop(currency)}
              <input inputMode="decimal" value={stop} onChange={(ev) => setStop(ev.target.value)} />
            </label>
            <label>
              {t.sizer.target(currency)}
              <input inputMode="decimal" value={target} onChange={(ev) => setTarget(ev.target.value)} />
            </label>
          </div>
          {e && s && s >= e && <p className="status status-error">{t.sizer.stopBelow}</p>}
          {sizing && (
            <div className="stats">
              <div>
                <span className="muted">{t.sizer.shares}</span>
                <strong>{sizing.shares}</strong>
              </div>
              <div>
                <span className="muted">{t.sizer.value}</span>
                <strong>{formatEur(sizing.valueEur)}</strong>
                <span className="muted small">{t.sizer.ofCapital(formatRatio(sizing.capitalPercent))}</span>
              </div>
              <div>
                <span className="muted">{t.sizer.maxLoss}</span>
                <strong className="down">{formatEur(sizing.shares * sizing.perShareEur)}</strong>
                <span className="muted small">
                  {t.sizer.perShare(formatLocal(e! - s!, currency))}
                </span>
              </div>
              {sizing.reward != null && (
                <div>
                  <span className="muted">{t.sizer.reward}</span>
                  <strong className={sizing.reward >= 2 ? 'up' : undefined}>
                    {formatNumber(Math.round(sizing.reward * 10) / 10)} R
                  </strong>
                </div>
              )}
            </div>
          )}
          {sizing && sizing.shares === 0 && <p className="muted small">{t.sizer.tooSmall}</p>}
          {sizing && sizing.capitalPercent > 100 && <p className="muted small">{t.sizer.overCapital}</p>}
        </>
      )}
    </section>
  )
}
