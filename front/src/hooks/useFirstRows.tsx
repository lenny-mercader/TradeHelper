import { useState } from 'react'
import { useT } from '../i18n/context'

/** Rows shown before "Show all" in the long tables. */
const FIRST_ROWS = 8

/** The rows of a long table: the first ones, then all of them on demand. */
export function useFirstRows<T>(rows: T[]) {
  const t = useT()
  const [all, setAll] = useState(false)
  const more = rows.length > FIRST_ROWS && (
    <button type="button" className="link book-more" aria-expanded={all} onClick={() => setAll((a) => !a)}>
      {all ? t.real.showLess : t.real.showAll(rows.length)}
    </button>
  )
  return { rows: all ? rows : rows.slice(0, FIRST_ROWS), more }
}
