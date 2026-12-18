import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useT } from '../i18n/context'
import { type TermId, useGlossary } from '../i18n/glossary'
import { Hint } from './Hint'

/** A term of the glossary: its definition on hover, focus or tap, with a link to the glossary. */
export function Term({ id, children }: { id: TermId; children?: ReactNode }) {
  const t = useT()
  const entry = useGlossary()[id]
  return (
    <Hint text={entry.text} more={<Link to={`/glossary#${id}`}>{t.glossaryPage.more}</Link>}>
      {children ?? entry.term}
    </Hint>
  )
}
