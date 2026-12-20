import { useEffect, useRef } from 'react'
import { useI18n } from '../i18n/context'
import { LOCALES } from '../i18n/locale'

/**
 * First visit only: asks for the language, in English, over the page. Every language is named
 * in itself ("Русский", "中文") so each reader recognises theirs. All look alike (none is put
 * forward); the browser's language gets the focus, so Enter accepts it; Escape does too. The choice is then remembered (see I18nProvider).
 *
 * A native modal <dialog>: focus stays inside, the page behind is inert, Escape is handled.
 */
export function LanguagePicker() {
  const { chosen, locale, setLocale, t } = useI18n()
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!chosen && dialog && !dialog.open) dialog.showModal()
  }, [chosen])

  if (chosen) return null
  return (
    <dialog
      ref={ref}
      className="language-picker"
      aria-labelledby="language-picker-title"
      lang="en"
      onCancel={(e) => {
        e.preventDefault()
        setLocale(locale)
      }}
    >
      <p className="eyebrow" aria-hidden="true">
        TradeHelper
      </p>
      <h2 id="language-picker-title">{t.picker.title}</h2>
      <ul className="language-options">
        {LOCALES.map((l) => (
          <li key={l.id}>
            <button
              type="button"
              lang={l.tag}
              className="secondary"
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- the dialog's suggested answer
              autoFocus={l.id === locale}
              onClick={() => setLocale(l.id)}
            >
              {l.native}
            </button>
          </li>
        ))}
      </ul>
      <p className="muted small">{t.picker.hint}</p>
    </dialog>
  )
}

/** The language menu at the bottom of every page, to change the choice later. */
export function LanguageSelect() {
  const { locale, setLocale, t } = useI18n()
  return (
    <label className="language-select">
      <span className="muted">{t.site.language}</span>
      <select value={locale} onChange={(e) => setLocale(e.target.value as typeof locale)}>
        {LOCALES.map((l) => (
          <option key={l.id} value={l.id} lang={l.tag}>
            {l.native}
          </option>
        ))}
      </select>
    </label>
  )
}
