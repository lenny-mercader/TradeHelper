import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router'
import { useI18n } from '../i18n/context'
import { type TermId, useGlossary } from '../i18n/glossary'
import { intlTag } from '../i18n/locale'

/** Every term of the site in alphabetical order, each with its own anchor (/glossary#pe). */
export function GlossaryPage() {
  const { t } = useI18n()
  const glossary = useGlossary()
  const { hash } = useLocation()
  const [filter, setFilter] = useState('')

  useEffect(() => {
    document.title = `${t.glossaryPage.title} · TradeHelper`
  }, [t])

  const terms = useMemo(() => {
    const collator = new Intl.Collator(intlTag(), { sensitivity: 'base' })
    return (Object.keys(glossary) as TermId[])
      .map((id) => ({ id, ...glossary[id] }))
      .sort((a, b) => collator.compare(a.term, b.term))
  }, [glossary])

  const wanted = filter.trim().toLocaleLowerCase()
  const shown = wanted
    ? terms.filter((x) => x.term.toLocaleLowerCase().includes(wanted) || x.text.toLocaleLowerCase().includes(wanted))
    : terms

  // Opened from a term's bubble: bring that term into view.
  useEffect(() => {
    const id = hash.slice(1)
    if (id) document.getElementById(`term-${id}`)?.scrollIntoView({ block: 'center' })
  }, [hash])

  return (
    <section className="glossary">
      <h1>{t.glossaryPage.title}</h1>
      <p className="muted">{t.glossaryPage.intro}</p>
      <label className="glossary-filter">
        <span className="sr-only">{t.glossaryPage.filter}</span>
        <input
          type="search"
          value={filter}
          placeholder={t.glossaryPage.filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      {shown.length === 0 ? (
        <p className="muted">{t.glossaryPage.none}</p>
      ) : (
        <dl className="glossary-list">
          {shown.map((x) => (
            <div key={x.id} id={`term-${x.id}`} className={hash === `#${x.id}` ? 'target' : undefined}>
              <dt>{x.term}</dt>
              <dd>{x.text}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
