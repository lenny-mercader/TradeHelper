import { useEffect } from 'react'
import { api } from '../api'
import { useApi } from '../hooks/useApi'
import {
  chosenCurrency,
  DISPLAY_CURRENCIES,
  type DisplayCurrency,
  setChosenCurrency,
  setRates,
} from '../hooks/useCurrency'
import { useT } from '../i18n/context'

const SYMBOLS: Partial<Record<DisplayCurrency, string>> = { EUR: '€', USD: '$', GBP: '£', JPY: '¥', CAD: '$' }

/** The currency amounts are shown in, at the bottom of every page next to the language. */
export function CurrencySelect() {
  const t = useT()
  // Today's rates, kept for the next visits (amounts are formatted with them).
  const fx = useApi('fx', () => api.fx())
  useEffect(() => {
    if (fx.data) setRates(fx.data)
  }, [fx.data])
  const chosen = chosenCurrency()
  return (
    <label className="language-select" title={t.site.currencyHint}>
      <span className="muted">{t.site.currency}</span>
      <select value={chosen} disabled={!fx.data} onChange={(e) => setChosenCurrency(e.target.value as DisplayCurrency)}>
        {DISPLAY_CURRENCIES.filter((c) => c === 'EUR' || c === chosen || fx.data?.[c]).map((c) => (
          <option key={c} value={c}>
            {SYMBOLS[c] ? `${c} ${SYMBOLS[c]}` : c}
          </option>
        ))}
      </select>
    </label>
  )
}
