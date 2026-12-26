import { useT } from '../i18n/context'
import { COLUMN_GROUPS, type ColumnGroup, type ColumnId, COLUMNS, columnState, type ColumnStates } from '../watchTable'

type Props = { columns: ColumnStates; onChange: (columns: ColumnStates) => void }

/** Every column of the advanced table, by theme: ticked to show it, with a button to reduce it. */
export function ColumnPicker({ columns, onChange }: Props) {
  const t = useT()
  return (
    <section className="panel watch-panel" aria-label={t.watchTable.columnsTitle}>
      <p className="muted small watch-panel-head">
        {t.watchTable.columnsHint}
        <span>
          <button
            type="button"
            className="link"
            onClick={() => onChange(Object.fromEntries(COLUMNS.map((id) => [id, 'shown'])) as ColumnStates)}
          >
            {t.watchTable.showAll}
          </button>
          <button type="button" className="link" onClick={() => onChange({})}>
            {t.watchTable.defaults}
          </button>
        </span>
      </p>
      <div className="watch-columns">
        {(Object.keys(COLUMN_GROUPS) as ColumnGroup[]).map((group) => (
          <fieldset key={group}>
            <legend>{t.watchTable.groups[group]}</legend>
            {(COLUMN_GROUPS[group] as readonly ColumnId[]).map((id) => {
              const state = columnState(columns, id)
              const { full } = t.watchTable.columns[id]
              return (
                <div key={id} className="watch-column">
                  <label>
                    <input
                      type="checkbox"
                      checked={state !== 'hidden'}
                      onChange={() => onChange({ ...columns, [id]: state === 'hidden' ? 'shown' : 'hidden' })}
                    />
                    {full}
                  </label>
                  {state !== 'hidden' && (
                    <button
                      type="button"
                      className="link"
                      aria-label={state === 'reduced' ? t.watchTable.expand(full) : t.watchTable.reduce(full)}
                      onClick={() => onChange({ ...columns, [id]: state === 'reduced' ? 'shown' : 'reduced' })}
                    >
                      {state === 'reduced' ? t.watchTable.expandShort : t.watchTable.reduceShort}
                    </button>
                  )}
                </div>
              )
            })}
          </fieldset>
        ))}
      </div>
    </section>
  )
}
