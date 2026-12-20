import { useAuth } from '@clerk/react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, realApi, type AccountKind, type ImportResult, type RealSummary, type RealTrade, type RealTradeKind } from '../api'
import { SearchBox } from '../components/SearchBox'
import { SignInPrompt } from '../components/SignInPrompt'
import { Status } from '../components/Status'
import { Term } from '../components/Term'
import { formatDate, formatEur, formatLocal, formatPercent, formatQuantity, formatRatio, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { usePolling } from '../hooks/usePolling'
import { useT } from '../i18n/context'

const KINDS: AccountKind[] = ['pea', 'cto', 'crypto']
const TRADE_KINDS: RealTradeKind[] = ['buy', 'sell', 'dividend', 'bonus']

/** The user's real accounts: what they traded at their broker, recorded here. */
export function RealPortfolioPage() {
  const t = useT()
  useDocumentTitle(t.real.title)
  const { isLoaded, isSignedIn, userId } = useAuth()
  const [version, setVersion] = useState(0)
  const reload = () => setVersion((v) => v + 1)
  // null: all the real accounts together.
  const [selected, setSelected] = useState<number | null>(null)
  const tick = usePolling(180_000, isLoaded && isSignedIn === true)
  const base = isLoaded && isSignedIn ? `${userId}:${version}` : null
  const accounts = useApi(base, () => realApi.accounts(), { keepPrevious: true })
  const key = base ? `${base}:${selected}` : null
  const summary = useApi(key ? `${key}:${tick}` : null, () => realApi.summary(selected), { keepPrevious: true })
  const trades = useApi(key, () => realApi.trades(selected), { keepPrevious: true })

  if (!isLoaded) return null
  const intro = (
    <>
      <header className="page-intro">
        <span className="eyebrow">{t.real.eyebrow}</span>
        <h1>{t.real.title}</h1>
      </header>
      <p className="muted">
        {t.real.intro} {t.real.simulatorMoved} <Link to="/simulator">{t.site.nav.simulator}</Link>.
      </p>
    </>
  )
  if (!isSignedIn) {
    return (
      <>
        {intro}
        <SignInPrompt title={t.real.pitchTitle} message={t.real.pitch} points={t.real.pitchPoints} />
      </>
    )
  }

  const list = accounts.data ?? []
  const current = list.find((a) => a.id === selected) ?? null

  async function remove() {
    if (!current || !window.confirm(t.real.deleteConfirm(current.name))) return
    await realApi.deleteAccount(current.id)
    setSelected(null)
    reload()
  }

  return (
    <>
      {intro}
      <Status loading={accounts.loading && !accounts.data} error={accounts.error} />
      {accounts.data && list.length === 0 && <p className="panel">{t.real.noAccount}</p>}
      {list.length > 0 && (
        <div className="segmented account-tabs" role="tablist">
          <button type="button" className={selected == null ? 'active' : ''} onClick={() => setSelected(null)}>
            {t.real.all}
          </button>
          {list.map((a) => (
            <button
              type="button"
              key={a.id}
              className={selected === a.id ? 'active' : ''}
              onClick={() => setSelected(a.id)}
            >
              {a.name} <span className="muted small">{t.real.kinds[a.kind]}</span>
            </button>
          ))}
        </div>
      )}

      {list.length > 0 && (
        <>
          <Status loading={summary.loading && !summary.data} error={summary.error} />
          {summary.data && <Totals s={summary.data} />}
          <h2 className="section-title">{t.real.positions}</h2>
          {summary.data && <Positions s={summary.data} />}

          <h2 className="section-title">{t.real.addTrade}</h2>
          <TradeForm accounts={list} defaultAccount={selected ?? list[0].id} onSaved={reload} />

          {current && <Import account={current} onDone={reload} />}

          <h2 className="section-title">{t.real.history}</h2>
          <Status loading={trades.loading && !trades.data} error={trades.error} />
          {trades.data && <Trades trades={trades.data} onChange={reload} />}
        </>
      )}

      <h2 className="section-title">{t.real.newAccount}</h2>
      <NewAccount onCreated={(id) => (setSelected(id), reload())} />
      {current && (
        <p>
          <button type="button" className="secondary" onClick={remove}>
            {t.real.deleteAccount(current.name)}
          </button>
        </p>
      )}
    </>
  )
}

function Totals({ s }: { s: RealSummary }) {
  const t = useT()
  const items: [string, number, boolean][] = [
    [t.real.value, s.value, false],
    [t.real.unrealized, s.unrealized, true],
    [t.real.realized, s.realized, true],
    [t.real.dividends, s.dividends, true],
    [t.real.fees, s.fees, false],
  ]
  return (
    <div className="stats">
      {items.map(([label, n, trend]) => (
        <div key={label}>
          <span className="muted">{label}</span>
          <strong className={trend ? trendClass(n) : undefined}>{formatEur(n)}</strong>
        </div>
      ))}
    </div>
  )
}

function Positions({ s }: { s: RealSummary }) {
  const t = useT()
  if (s.positions.length === 0) return <p className="muted">{t.real.noPosition}</p>
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th className="left">{t.portfolio.colStock}</th>
            <th>{t.portfolio.colQuantity}</th>
            <th className="hide-mobile">
              <Term id="costBasis">{t.portfolio.colCost}</Term>
            </th>
            <th className="hide-mobile">{t.portfolio.colLast}</th>
            <th>{t.portfolio.colValue}</th>
            <th>
              <Term id="pnl">{t.portfolio.colPnl}</Term>
            </th>
            <th className="hide-mobile">
              <Term id="weight">{t.portfolio.colWeight}</Term>
            </th>
          </tr>
        </thead>
        <tbody>
          {s.positions.map((p) => (
            <tr key={p.symbol}>
              <td className="left">
                <Link to={`/stock/${encodeURIComponent(p.symbol)}`}>{p.symbol}</Link>{' '}
                <span className="muted">{p.name ?? ''}</span>
              </td>
              <td>{formatQuantity(p.quantity)}</td>
              <td className="hide-mobile">{formatEur(p.average_cost)}</td>
              <td className="hide-mobile">
                {formatEur(p.close)}
                {p.currency !== 'EUR' && <div className="muted small">{formatLocal(p.close_local, p.currency)}</div>}
              </td>
              <td>{formatEur(p.value)}</td>
              <td className={trendClass(p.pnl)}>
                {formatEur(p.pnl)}
                <div className="small">{formatPercent(p.pnl_percent)}</div>
              </td>
              <td className="hide-mobile">{formatRatio(p.weight)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const today = () => new Date().toISOString().slice(0, 10)
const num = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(',', '.')))

function TradeForm({
  accounts,
  defaultAccount,
  onSaved,
}: {
  accounts: { id: number; name: string }[]
  defaultAccount: number
  onSaved: () => void
}) {
  const t = useT()
  const [symbol, setSymbol] = useState<string | null>(null)
  const quote = useApi(symbol, () => api.instrument(symbol!))
  const [account, setAccount] = useState(defaultAccount)
  const [kind, setKind] = useState<RealTradeKind>('buy')
  const [date, setDate] = useState(today)
  const [quantity, setQuantity] = useState('')
  const [price, setPrice] = useState('')
  const [amount, setAmount] = useState('')
  const [fee, setFee] = useState('')
  const [tax, setTax] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const traded = kind === 'buy' || kind === 'sell'

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!symbol) return
    setBusy(true)
    setMessage(null)
    try {
      await realApi.addTrade(account, {
        symbol,
        kind,
        date,
        quantity: num(quantity),
        price: traded ? num(price) : undefined,
        amount: traded ? undefined : num(amount),
        fee: num(fee),
        tax: num(tax),
      })
      setMessage({ ok: true, text: t.real.saved })
      setQuantity('')
      setPrice('')
      setAmount('')
      setFee('')
      setTax('')
      onSaved()
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : t.real.failed })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      <SearchBox placeholder={t.real.search} onSelect={(r) => setSymbol(r.symbol)} />
      <Status loading={quote.loading} error={quote.error} />
      {quote.data && (
        <form className="real-trade-form" onSubmit={submit}>
          <h3 className="order-title">
            {quote.data.symbol} <span className="muted">{quote.data.name ?? ''}</span>
          </h3>
          <div className="segmented">
            {TRADE_KINDS.map((k) => (
              <button type="button" key={k} className={kind === k ? 'active' : ''} onClick={() => setKind(k)}>
                {t.real.tradeKinds[k]}
              </button>
            ))}
          </div>
          <div className="form-grid">
            {accounts.length > 1 && (
              <label>
                {t.real.account}
                <select value={account} onChange={(e) => setAccount(Number(e.target.value))}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {t.real.date}
              <input type="date" value={date} max={today()} required onChange={(e) => setDate(e.target.value)} />
            </label>
            {kind !== 'dividend' && (
              <label>
                {t.real.quantity}
                <input inputMode="decimal" value={quantity} required={traded} onChange={(e) => setQuantity(e.target.value)} />
              </label>
            )}
            {traded ? (
              <label>
                {t.real.price(quote.data.currency ?? 'EUR')}
                <input inputMode="decimal" value={price} required onChange={(e) => setPrice(e.target.value)} />
              </label>
            ) : (
              <label>
                {kind === 'dividend' ? t.real.amountDividend : t.real.amountBonus}
                <input inputMode="decimal" value={amount} required onChange={(e) => setAmount(e.target.value)} />
              </label>
            )}
            {kind !== 'bonus' && (
              <label>
                {t.real.fee}
                <input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} />
              </label>
            )}
            {kind !== 'bonus' && (
              <label>
                {t.real.tax}
                <input inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} />
              </label>
            )}
          </div>
          <button type="submit" disabled={busy}>
            {t.real.save}
          </button>
          {message && (
            <p className={`status ${message.ok ? 'status-ok' : 'status-error'}`} role={message.ok ? 'status' : 'alert'}>
              {message.text}
            </p>
          )}
        </form>
      )}
    </div>
  )
}

function Trades({ trades, onChange }: { trades: RealTrade[]; onChange: () => void }) {
  const t = useT()
  if (trades.length === 0) return <p className="muted">{t.real.noTrade}</p>
  async function remove(id: number) {
    if (!window.confirm(t.real.deleteTradeConfirm)) return
    await realApi.deleteTrade(id)
    onChange()
  }
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th className="left">{t.real.date}</th>
            <th className="left">{t.real.operation}</th>
            <th>{t.real.quantity}</th>
            <th className="hide-mobile">{t.real.priceShort}</th>
            <th>{t.real.amount}</th>
            <th className="hide-mobile">{t.real.fee}</th>
            <th aria-label={t.real.delete} />
          </tr>
        </thead>
        <tbody>
          {trades.map((tr) => (
            <tr key={tr.id}>
              <td className="left">{formatDate(tr.traded_at.slice(0, 10))}</td>
              <td className="left">
                {t.real.tradeKinds[tr.kind]}{' '}
                <Link to={`/stock/${encodeURIComponent(tr.symbol)}`}>{tr.symbol}</Link>
              </td>
              <td>{tr.quantity ? formatQuantity(tr.quantity) : '—'}</td>
              <td className="hide-mobile">{tr.price != null ? formatLocal(tr.price, tr.price_currency) : '—'}</td>
              <td>{formatEur(tr.kind === 'buy' ? -tr.amount : tr.amount)}</td>
              <td className="hide-mobile">{tr.fee + tr.tax ? formatEur(tr.fee + tr.tax) : '—'}</td>
              <td>
                <button type="button" className="link" onClick={() => remove(tr.id)} title={t.real.delete}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function NewAccount({ onCreated }: { onCreated: (id: number) => void }) {
  const t = useT()
  const [kind, setKind] = useState<AccountKind>('cto')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      const a = await realApi.createAccount({ kind, name: name.trim() || t.real.kinds[kind] })
      setName('')
      onCreated(a.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : t.real.failed)
    }
  }
  return (
    <form className="panel form-grid" onSubmit={submit}>
      <label>
        {t.real.accountKind}
        <select value={kind} onChange={(e) => setKind(e.target.value as AccountKind)}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t.real.kinds[k]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t.real.accountName}
        <input value={name} maxLength={60} placeholder={t.real.namePlaceholder} onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="submit">{t.real.create}</button>
      {error && (
        <p className="status status-error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}

function Import({ account, onDone }: { account: { id: number; name: string }; onDone: () => void }) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function pick(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setResult(null)
    setError(null)
    try {
      setResult(await realApi.importTradeRepublic(account.id, await file.text()))
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : t.real.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2 className="section-title">{t.real.importTitle(account.name)}</h2>
      <div className="panel">
        <p className="muted">{t.real.importHint}</p>
        <label className="button secondary file-button">
          {busy ? t.real.importing : t.real.importButton}
          <input
            type="file"
            accept=".csv,text/csv"
            hidden
            disabled={busy}
            onChange={(e) => {
              void pick(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        {result && (
          <p className="status status-ok" role="status">
            {t.real.importResult(result.imported, result.duplicates, result.ignored)}
            {result.unresolved.length > 0 && (
              <>
                <br />
                {t.real.importUnresolved(result.unresolved.join(', '))}
              </>
            )}
          </p>
        )}
        {error && (
          <p className="status status-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </>
  )
}
