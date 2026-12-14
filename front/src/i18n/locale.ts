/** The site's languages, and the one in use. Plain module (no React) so formatters can read it. */

export type Locale = 'en' | 'fr' | 'es' | 'ru' | 'zh'

export type LocaleInfo = {
  id: Locale
  /** The language's name in itself, as shown in the language picker. */
  native: string
  /** BCP 47 tag for Intl (numbers, dates) and the `lang` attribute. */
  tag: string
}

/** Picker order: English first (the picker's own language), then the others. */
export const LOCALES: LocaleInfo[] = [
  { id: 'en', native: 'English', tag: 'en-US' },
  { id: 'fr', native: 'Français', tag: 'fr-FR' },
  { id: 'es', native: 'Español', tag: 'es-ES' },
  { id: 'ru', native: 'Русский', tag: 'ru-RU' },
  { id: 'zh', native: '中文', tag: 'zh-CN' },
]

const STORAGE_KEY = 'tradehelper:locale'

const isLocale = (v: unknown): v is Locale => LOCALES.some((l) => l.id === v)

/** The language chosen on an earlier visit, or null on a first visit. */
export function storedLocale(): Locale | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return isLocale(v) ? v : null
  } catch {
    return null // storage blocked: the picker shows each visit
  }
}

export function storeLocale(locale: Locale) {
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    // storage blocked: the choice lasts for this visit only
  }
}

/** Best guess from the browser's languages, highlighted in the picker. */
export function browserLocale(): Locale {
  const langs = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language])
  for (const l of langs) {
    const base = l.toLowerCase().split('-')[0]
    if (isLocale(base)) return base
  }
  return 'en'
}

let current: LocaleInfo = LOCALES.find((l) => l.id === 'fr')!

/** Tag of the language in use, for Intl formatters. */
export const intlTag = () => current.tag
export const currentLocale = () => current.id

export function applyLocale(locale: Locale) {
  current = LOCALES.find((l) => l.id === locale) ?? current
  if (typeof document !== 'undefined') document.documentElement.lang = current.tag // zh-CN: browsers pick a Simplified Chinese font
}
