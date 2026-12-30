import { type FormEvent, useState } from 'react'
import { api, type PortfolioItem } from '../api'
import { useT } from '../i18n/context'
import { AccountPicker } from './AccountPicker'

const DEFAULT_CASH = '10000'

/** Which of the simulator's portfolios is shown, comparing them, and adding one. */
export function PortfolioBar({
  all,
  current,
  comparing,
  onCompare,
  onChoose,
  onCreated,
}: {
  all: PortfolioItem[]
  current: PortfolioItem | null
  /** They are shown side by side, none of them on its own. */
  comparing: boolean
  onCompare: () => void
  onChoose: (id: number) => void
  onCreated: (id: number) => void
}) {
  const t = useT()
  const [adding, setAdding] = useState(false)
  return (
    <>
      <div className="account-bar">
        {all.length > 1 ? (
          <AccountPicker
            label={t.portfolio.which}
            accounts={all.map((p) => ({ id: p.id, name: p.name ?? t.portfolio.mainName }))}
            current={current?.id ?? null}
            comparingLabel={comparing ? t.portfolio.compareTitle : undefined}
            onChoose={(id) => { if (id != null) onChoose(id) }}
          />
        ) : (
          <strong className="book-account">{current?.name ?? t.portfolio.mainName}</strong>
        )}
        {all.length > 1 && (
          <button type="button" className="link book-add" onClick={onCompare}>
            <span aria-hidden="true">{comparing ? '×' : '⇄'}</span>{' '}
            <span className="book-add-label">{comparing ? t.portfolio.compareClose : t.portfolio.compare}</span>
          </button>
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
  const [mcp, setMcp] = useState(false)
  const { busy, error, run } = useAction()
  const example = t.portfolio.nameExample(count + 1)
  // "10 000", "10.000,50" would be ambiguous: spaces are dropped, a comma is a decimal point.
  const amount = Number(cash.replace(/\s/g, '').replace(',', '.'))
  const valid = cash.trim() !== '' && Number.isFinite(amount) && amount > 0

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    void run(async () => {
      const created = await api.createPortfolio({ name: name.trim() || example, initial_cash: amount, mcp })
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
      <McpBox checked={mcp} onChange={setMcp} help={t.portfolio.mcpHelp} />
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
      await api.changePortfolio(current.id, { name: name.trim() })
      setName(null)
      onChange()
    })
  }
  function open(mcp: boolean) {
    void run(async () => {
      await api.changePortfolio(current.id, { mcp })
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
        <McpBox checked={current.mcp} disabled={busy} onChange={open} title={t.portfolio.mcpHelp} />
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
      {current.mcp && <McpAddress />}
      <Problem text={error} />
    </>
  )
}

/** Whether the user's AI assistants may see the portfolio and trade in it. */
function McpBox({
  checked,
  disabled,
  onChange,
  title,
  help,
}: {
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  title?: string
  help?: string
}) {
  const t = useT()
  return (
    <label className="mcp-box" title={title}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {t.portfolio.mcpOpen}
        {help && <small className="muted">{help}</small>}
      </span>
    </label>
  )
}

/** Where the assistant connects: this site's own address (front/vercel.json leads it to the server). */
function McpAddress() {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const address = `${location.origin}/mcp`
  return (
    <p className="mcp-address muted small">
      {t.portfolio.mcpAddress} <code>{address}</code>
      <button
        type="button"
        className="link"
        onClick={() => void navigator.clipboard.writeText(address).then(() => setCopied(true))}
      >
        {copied ? t.portfolio.copied : t.portfolio.copy}
      </button>
    </p>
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
