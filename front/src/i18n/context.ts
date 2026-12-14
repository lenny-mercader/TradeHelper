import { createContext, useContext } from 'react'
import type { Locale } from './locale'
import type { Messages } from './messages/fr'
import { fr } from './messages/fr'

type I18n = {
  locale: Locale
  /** False until the visitor picks a language (first visit). */
  chosen: boolean
  setLocale: (locale: Locale) => void
  t: Messages
}

export const I18nContext = createContext<I18n>({ locale: 'fr', chosen: true, setLocale: () => {}, t: fr })

export const useI18n = () => useContext(I18nContext)

/** The texts of the current language: `t.nav.market`, `t.catalog.count(12)`. */
export const useT = () => useContext(I18nContext).t
