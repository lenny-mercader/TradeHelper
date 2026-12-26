import type { Sort, SortKey } from '../watchTable'

type Props = { by: SortKey; label: string; title?: string; sort: Sort; onSort: (by: SortKey) => void }

/** A column title that sorts the table, as in the catalogue. */
export function SortHeader({ by, label, title, sort, onSort }: Props) {
  const current = sort.by === by
  return (
    <button type="button" title={title} className={`sort-header${current ? ' current' : ''}`} onClick={() => onSort(by)}>
      {label}
      <span aria-hidden="true">{current ? (sort.order === 'asc' ? '↑' : '↓') : '↕'}</span>
    </button>
  )
}
