import { type ReactNode, useCallback, useMemo, useState } from 'react'
import { type Locale, applyLocale, browserLocale, storeLocale, storedLocale } from './locale'
import { MESSAGES } from './messages'
import { I18nContext } from './context'

/**
 * Holds the language. On a first visit nothing is stored: the language picker shows (see
 * LanguagePicker) over a page already in the browser's language; the choice is then saved in
 * this browser for later visits.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(() => {
    const saved = storedLocale()
    const locale = saved ?? browserLocale()
    applyLocale(locale)
    return { locale, chosen: saved !== null }
  })

  const setLocale = useCallback((locale: Locale) => {
    applyLocale(locale)
    storeLocale(locale)
    setState({ locale, chosen: true })
  }, [])

  const value = useMemo(
    () => ({ locale: state.locale, chosen: state.chosen, setLocale, t: MESSAGES[state.locale] }),
    [state, setLocale],
  )
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
