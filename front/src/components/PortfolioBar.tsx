import { type FormEvent, useState } from 'react'
import { api, type PortfolioItem } from '../api'
import { useT } from '../i18n/context'

const DEFAULT_CASH = '10000'

/** Which of the simulator's portfolios is shown, and adding one. */
export function PortfolioBar({
  all,
  current,
  onChoose,
  onCreated,
}: {
  all: PortfolioItem[]
  current: PortfolioItem | null
  onChoose: (id: number) => void
  onCreated: (id: number) => void
}) {
  const t = useT()
  const [adding, setAdding] = useState(false)
  return (
    <>
      <div className="account-bar">
        {all.length > 1 ? (
          <div className="segmented account-tabs" role="group" aria-label={t.portfolio.which}>
            {all.map((p) => (
              <button type="button" key={p.id} aria-pressed={p.id === current?.id} onClick={() => onChoose(p.id)}>
                {p.name ?? t.portfolio.mainName}
              </button>
            ))}
          </div>
        ) : (
          <strong className="book-account">{current?.name ?? t.portfolio.mainName}</strong>
        )}
        <button type="button" className="link book-add" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
          <span aria-hidden="true">{adding ? '×' : '+'}</span>{' '}
          <span className="book-add-label">{adding ? t.real.close : t.portfolio.add}</span>
        </button>
      </div>
      {adding && (
        <NewPortfolio
          count={all.length}
          onCreated={(id) => {
            setAdding(false)
            onCreated(id)
          }}
        />
      )}
    </>
  )
}

function NewPortfolio({ count, onCreated }: { count: number; onCreated: (id: number) => void }) {
  const t = useT()
  const [name, setName] = useState('')
  const [cash, setCash] = useState(DEFAULT_CASH)
  const { busy, error, run } = useAction()
  const example = t.portfolio.nameExample(count + 1)
  // "10 000", "10.000,50" would be ambiguous: spaces are dropped, a comma is a decimal point.
  const amount = Number(cash.replace(/\s/g, '').replace(',', '.'))
  const valid = cash.trim() !== '' && Number.isFinite(amount) && amount > 0

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    void run(async () => {
      const created = await api.createPortfolio({ name: name.trim() || example, initial_cash: amount })
      onCreated(created.id)
    })
  }

  return (
    <form className="panel form-grid" onSubmit={submit}>
      <label>
        {t.portfolio.name}
        <input value={name} maxLength={60} placeholder={example} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        {t.portfolio.initialCash}
        <input value={cash} inputMode="decimal" required onChange={(e) => setCash(e.target.value)} />
      </label>
      <button type="submit" disabled={busy || !valid}>
        {t.portfolio.create}
      </button>
      <Problem text={error} />
    </form>
  )
}

/** Renaming, starting again and deleting the portfolio shown, at the foot of the page. */
export function PortfolioActions({
  current,
  alone,
  initialCash,
  onChange,
  onReset,
  onDeleted,
}: {
  current: PortfolioItem
  /** The last one can't be deleted, only reset. */
  alone: boolean
  /** Its starting cash, in the user's display currency. */
  initialCash: string
  onChange: () => void
  onReset: () => void
  onDeleted: () => void
}) {
  const t = useT()
  const shown = current.name ?? t.portfolio.mainName
  const [name, setName] = useState<string | null>(null) // null: not renaming
  const { busy, error, run } = useAction()

  function rename(e: FormEvent) {
    e.preventDefault()
    if (!name?.trim()) return
    void run(async () => {
      await api.renamePortfolio(current.id, name.trim())
      setName(null)
      onChange()
    })
  }
  function reset() {
    if (!window.confirm(t.portfolio.resetConfirm(shown, initialCash))) return
    void run(async () => {
      await api.resetPortfolio(current.id)
      onReset()
    }, t.portfolio.resetFailed)
  }
  function remove() {
    if (!window.confirm(t.portfolio.removeConfirm(shown))) return
    void run(async () => {
      await api.deletePortfolio(current.id)
      onDeleted()
    })
  }

  return (
    <>
      <div className="account-bar portfolio-actions">
        <strong className="book-account">{shown}</strong>
        <button type="button" className="link" aria-expanded={name != null} onClick={() => setName(name == null ? shown : null)}>
          {t.portfolio.rename}
        </button>
        <button type="button" className="link" disabled={busy} onClick={reset}>
          {t.portfolio.reset(initialCash)}
        </button>
        {!alone && (
          <button type="button" className="link account-delete" disabled={busy} onClick={remove}>
            {t.portfolio.remove}
          </button>
        )}
      </div>
      {name != null && (
        <form className="panel form-grid" onSubmit={rename}>
          <label>
            {t.portfolio.name}
            <input value={name} maxLength={60} required onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="submit" disabled={busy || !name.trim()}>
            {t.portfolio.save}
          </button>
        </form>
      )}
      <Problem text={error} />
    </>
  )
}

/** Runs one request at a time and keeps its error, in the user's language. */
function useAction() {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(action: () => Promise<void>, failed?: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(failed ?? (err instanceof Error ? err.message : t.portfolio.failed))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

function Problem({ text }: { text: string | null }) {
  return (
    text && (
      <p className="status status-error" role="alert">
        {text}
      </p>
    )
  )
}
