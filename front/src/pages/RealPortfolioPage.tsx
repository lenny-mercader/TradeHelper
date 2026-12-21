import { useAuth } from '@clerk/react'
import { type CSSProperties, type FormEvent, type ReactNode, useState } from 'react'
import { Link } from 'react-router'
import { realApi, type AccountKind, type RealAccount, type ImportResult, type RealSummary, type RealTrade, type TaxYear, type PortfolioRisk, BENCHMARKS, type TradePlan } from '../api'
import { PortfolioChart } from '../components/PortfolioChart'
import { CompareToggle } from '../components/QuickActions'
import { RealTradeForm } from '../components/RealTradeForm'
import { SignInPrompt } from '../components/SignInPrompt'
import { Status } from '../components/Status'
import { Term } from '../components/Term'
import { downloadCsv } from '../csv'
import { formatDate, formatEur, formatLocal, formatNumber, formatPercent, formatQuantity, formatRatio, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { useBenchmark } from '../hooks/useBenchmark'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { usePolling } from '../hooks/usePolling'
import { useProMode } from '../hooks/useProMode'
import { useT } from '../i18n/context'

const KINDS: AccountKind[] = ['pea', 'cto', 'crypto']
/** Rows shown before "Show all" in the long tables. */
const FIRST_ROWS = 8

/** The user's real accounts: what they traded at their broker, recorded here. */
export function RealPortfolioPage() {
  const t = useT()
  useDocumentTitle(t.real.title)
  const { isLoaded, isSignedIn, userId } = useAuth()

  if (!isLoaded) return null
  if (!isSignedIn) {
    return (
      <>
        <header className="page-intro">
          <span className="eyebrow">{t.real.eyebrow}</span>
          <h1>{t.real.title}</h1>
        </header>
        <Intro />
        <SignInPrompt title={t.real.pitchTitle} message={t.real.pitch} points={t.real.pitchPoints} />
      </>
    )
  }
  return <RealPortfolio userId={userId} />
}

/** What the page is for, and where the paper portfolio went. */
function Intro({ className = 'muted' }: { className?: string }) {
  const t = useT()
  return (
    <p className={className}>
      {t.real.intro} {t.real.simulatorMoved} <Link to="/simulator">{t.site.nav.simulator}</Link>.
    </p>
  )
}

/**
 * The signed-in page: the value and the curve first, then the positions. Advanced mode lays out
 * every section; simple mode folds the ones after the positions, each with its headline figure.
 */
export function RealPortfolio({ userId }: { userId: string }) {
  const t = useT()
  const pro = useProMode()
  const [version, setVersion] = useState(0)
  const reload = () => setVersion((v) => v + 1)
  // null: all the real accounts together.
  const [selected, setSelected] = useState<number | null>(null)
  // The form opened from the head: recording an operation, or adding an account.
  const [open, setOpen] = useState<'trade' | 'account' | null>(null)
  const toggle = (what: 'trade' | 'account') => setOpen((o) => (o === what ? null : what))
  const tick = usePolling(180_000, true)
  const base = `${userId}:${version}`
  const accounts = useApi(base, () => realApi.accounts(), { keepPrevious: true })
  const key = `${base}:${selected}`
  const summary = useApi(`${key}:${tick}`, () => realApi.summary(selected), { keepPrevious: true })
  const trades = useApi(key, () => realApi.trades(selected), { keepPrevious: true })
  const tax = useApi(base, () => realApi.tax(), { keepPrevious: true })
  const [benchmark] = useBenchmark() // picked in the compare bar at the bottom
  const history = useApi(`${key}:${benchmark}:history`, () => realApi.history(selected, benchmark), {
    keepPrevious: true,
  })
  const risk = useApi(`${key}:${benchmark}`, () => realApi.risk(selected, benchmark), { keepPrevious: true })

  const list = accounts.data ?? []
  // With a single account, "all" and that account are the same thing: no tabs, it is the current one.
  const single = list.length === 1
  const current = list.find((a) => a.id === selected) ?? (single ? list[0] : null)
  const s = list.length > 0 ? summary.data : null
  const hasCurve = history.data != null && history.data.dates.length >= 2

  async function remove() {
    if (!current || !window.confirm(t.real.deleteConfirm(current.name))) return
    await realApi.deleteAccount(current.id)
    setSelected(null)
    reload()
  }

  // Which account is shown, adding one, deleting it: above the curve, or at the foot of the page when
  // there is only one to show.
  const accountBar = (
    <>
      <div className="account-bar">
        {single ? (
          <strong className="book-account">{list[0].name}</strong>
        ) : (
          <div className="segmented account-tabs" role="group" aria-label={t.real.account}>
            <button type="button" aria-pressed={selected == null} onClick={() => setSelected(null)}>
              {t.real.all}
            </button>
            {list.map((a) => (
              <button type="button" key={a.id} aria-pressed={selected === a.id} onClick={() => setSelected(a.id)}>
                {a.name}
                {/* The kind only when the name does not already say it. */}
                {!a.name.toLowerCase().includes(t.real.kinds[a.kind].toLowerCase()) && (
                  <span className="muted small"> {t.real.kinds[a.kind]}</span>
                )}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="link book-add" aria-expanded={open === 'account'} onClick={() => toggle('account')}>
          <span aria-hidden="true">{open === 'account' ? '×' : '+'}</span>{' '}
          <span className="book-add-label">{open === 'account' ? t.real.close : t.real.newAccount}</span>
        </button>
        {/* The account being viewed can be deleted right here (its trades go with it). */}
        {current && (
          <button type="button" className="link account-delete" onClick={remove} title={t.real.deleteAccount(current.name)}>
            {t.real.deleteThis}
          </button>
        )}
      </div>
      {open === 'account' && (
        <NewAccount onCreated={(id) => (setSelected(id), setOpen(null), reload())} />
      )}
    </>
  )

  return (
    <div className={`book${single ? ' is-single' : ''}`}>
      <header className="book-head">
        <div className="book-id">
          {pro && <span className="eyebrow page-eyebrow">{t.real.eyebrow}</span>}
          <div className="book-headline">
            <h1>{t.real.title}</h1>
            {s && (
              <div className="book-quote">
                <p className="book-value">
                  <strong>{formatEur(s.value)}</strong>
                  {/* The label goes with the gain, not with the value. */}
                  <span className="book-gains">
                    <span className={`book-gain ${trendClass(s.unrealized)}`}>
                      {s.unrealized > 0 && '+'}
                      {formatEur(s.unrealized)}
                      {s.cost > 0 && ` · ${formatPercent((s.unrealized / s.cost) * 100)}`}
                    </span>
                    <span className="muted small">{t.real.unrealized}</span>
                  </span>
                </p>
              </div>
            )}
          </div>
        </div>
        {list.length > 0 && (
          <button
            type="button"
            className={`book-record${open === 'trade' ? ' secondary' : ''}`}
            aria-expanded={open === 'trade'}
            onClick={() => toggle('trade')}
          >
            {open === 'trade' ? t.real.close : `+ ${t.real.addTrade}`}
          </button>
        )}
      </header>

      <Status loading={accounts.loading && !accounts.data} error={accounts.error} />
      {accounts.data && list.length === 0 && (
        <section className="book-start">
          <Intro />
          <p>{t.real.noAccount}</p>
          <NewAccount onCreated={(id) => (setSelected(id), setOpen('trade'), reload())} />
        </section>
      )}

      {list.length > 0 && (
        <>
          {!single && accountBar}
          {open === 'trade' && (
            <section className="book-forms" aria-label={t.real.addTrade}>
              <div>
                <h2 className="section-title">{t.real.addTrade}</h2>
                <RealTradeForm
                  key={selected ?? 'all'}
                  accounts={list}
                  defaultAccount={selected ?? list[0].id}
                  onSaved={reload}
                />
              </div>
              {current && (
                <div>
                  <Import key={current.id} account={current} onDone={reload} />
                </div>
              )}
            </section>
          )}

          <Status loading={summary.loading && !summary.data} error={summary.error} />
          <div className={`book-first${hasCurve || (history.loading && !history.data) ? '' : ' no-curve'}`}>
            {history.loading && !history.data && (
              <section className="panel book-curve is-loading" aria-busy="true">
                <div className="perf-chart-plot" />
              </section>
            )}
            {hasCurve && history.data && (
              <section className="panel book-curve">
                <h2 className="sr-only">{t.real.historyTitle}</h2>
                <PortfolioChart history={history.data} benchmarkLabel={t.real.historyIndex} compact />
              </section>
            )}
            {s && <Totals s={s} />}
          </div>

          {s && <Positions s={s} pro={pro} />}

          <div className={pro ? undefined : 'book-folds'}>
            {s && s.positions.length > 0 && (
              <Section
                title={t.real.riskTitle}
                folded={!pro}
                note={risk.data?.volatility != null && `${t.real.riskVolatility} ${formatRatio(risk.data.volatility)}`}
              >
                <Status loading={risk.loading && !risk.data} error={risk.error} />
                {risk.data && <RiskPanel r={risk.data} />}
              </Section>
            )}
            {s && <Journal s={s} folded={!pro} />}
            <Section title={t.real.taxTitle} folded={!pro} note={tax.data?.[0] && String(tax.data[0].year)}>
              <Status loading={tax.loading && !tax.data} error={tax.error} />
              {tax.data && <TaxSummary rows={tax.data} />}
            </Section>
            <Trades
              trades={trades.data}
              status={<Status loading={trades.loading && !trades.data} error={trades.error} />}
              accounts={list}
              onChange={reload}
              folded={!pro}
            />
          </div>
          <footer className="book-foot">
            {single && accountBar}
            <Intro className="muted small" />
          </footer>
        </>
      )}
    </div>
  )
}

/** A titled part of the page; folded (simple mode), one line with its headline figure. */
function Section({
  title,
  note,
  action,
  folded,
  children,
}: {
  title: string
  note?: ReactNode
  action?: ReactNode
  folded: boolean
  children: ReactNode
}) {
  if (folded) {
    return (
      <details className="book-fold">
        <summary>
          <h2>{title}</h2>
          {note && <span className="muted small">{note}</span>}
        </summary>
        <div className="book-fold-body">
          {children}
          {action}
        </div>
      </details>
    )
  }
  return (
    <section className="book-section">
      <div className="book-section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Key figures on one row, cells of equal width (`cells` of them: no hole on the last line). */
function Figures({ cells, className = '', children }: { cells: number; className?: string; children: ReactNode }) {
  return (
    <div className={`stats book-stats ${className}`} style={{ '--cells': cells } as CSSProperties}>
      {children}
    </div>
  )
}

/** The rows of a long table: the first ones, then all of them on demand. */
function useFirstRows<T>(rows: T[]) {
  const t = useT()
  const [all, setAll] = useState(false)
  const more = rows.length > FIRST_ROWS && (
    <button type="button" className="link book-more" aria-expanded={all} onClick={() => setAll((a) => !a)}>
      {all ? t.real.showLess : t.real.showAll(rows.length)}
    </button>
  )
  return { rows: all ? rows : rows.slice(0, FIRST_ROWS), more }
}

/** What the head does not already say: the value and the unrealized gain are up there. */
function Totals({ s }: { s: RealSummary }) {
  const t = useT()
  return (
    <Figures cells={3} className="book-totals">
      <div>
        <span className="muted">{t.real.realized}</span>
        <strong className={trendClass(s.realized)}>{formatEur(s.realized)}</strong>
      </div>
      <div>
        <span className="muted">{t.real.dividends}</span>
        <strong className={trendClass(s.dividends)}>{formatEur(s.dividends)}</strong>
      </div>
      <div>
        <span className="muted">{t.real.fees}</span>
        <strong>{formatEur(s.fees)}</strong>
      </div>
    </Figures>
  )
}

/** The current positions over the last year, against the index picked in the compare bar. */
function AnnualReturn({ r }: { r: PortfolioRisk }) {
  const t = useT()
  return (
    <div title={t.real.riskReturnHint}>
      <span className="muted">{t.real.riskReturn}</span>
      <strong className={trendClass(r.annual_return)}>{formatPercent(r.annual_return)}</strong>
      <span className="muted small">{t.real.riskVersus(BENCHMARKS[r.benchmark], formatPercent(r.market.annual_return))}</span>
    </div>
  )
}

function Positions({ s, pro }: { s: RealSummary; pro: boolean }) {
  const t = useT()
  return (
    <section className="book-section">
      <div className="book-section-head">
        <h2>{t.real.positions}</h2>
      </div>
      {s.positions.length === 0 ? (
        <p className="muted">{t.real.noPosition}</p>
      ) : (
        <div className="table-wrap">
          <table className="data book-positions">
            <thead>
              <tr>
                <th className="left">{t.portfolio.colStock}</th>
                {pro && <th className="hide-mobile">{t.portfolio.colQuantity}</th>}
                {pro && (
                  <th className="hide-mobile">
                    <Term id="costBasis">{t.portfolio.colCost}</Term>
                  </th>
                )}
                {pro && <th className="hide-mobile">{t.portfolio.colLast}</th>}
                <th>{t.portfolio.colValue}</th>
                <th className="book-nowrap">
                  <Term id="pnl">{t.portfolio.colPnl}</Term>
                </th>
                {pro && (
                  <th className="hide-mobile">
                    <Term id="weight">{t.portfolio.colWeight}</Term>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {s.positions.map((p) => (
                <tr key={p.symbol}>
                  <td className="left">
                    <div className="book-stock">
                      <CompareToggle symbol={p.symbol} />
                      <div>
                        {/* Simple mode: the company first, its code below. */}
                        <Link className="book-stock-name" to={`/stock/${encodeURIComponent(p.symbol)}`}>
                          {pro ? p.symbol : (p.name ?? p.symbol)}
                        </Link>
                        {p.name && <div className="muted small book-stock-name">{pro ? p.name : p.symbol}</div>}
                        {s.plans[p.symbol] && <PlanLine plan={s.plans[p.symbol]} price={p.close_local ?? p.close} />}
                      </div>
                    </div>
                  </td>
                  {pro && <td className="hide-mobile">{formatQuantity(p.quantity)}</td>}
                  {pro && <td className="hide-mobile">{formatEur(p.average_cost)}</td>}
                  {pro && (
                    <td className="hide-mobile">
                      {formatEur(p.close)}
                      {p.currency !== 'EUR' && <div className="muted small">{formatLocal(p.close_local, p.currency)}</div>}
                    </td>
                  )}
                  <td>
                    {formatEur(p.value)}
                    {/* Without the detailed columns: how many, at which price. */}
                    <div className={`muted small${pro ? ' mobile-only' : ''}`}>
                      {formatQuantity(p.quantity)} × {formatEur(p.close)}
                    </div>
                  </td>
                  <td className={trendClass(p.pnl)}>
                    {formatEur(p.pnl)}
                    <div className="small">{formatPercent(p.pnl_percent)}</div>
                  </td>
                  {pro && (
                    <td className="hide-mobile">
                      {formatRatio(p.weight)}
                      <span className="book-weight" aria-hidden="true">
                        <span style={{ width: `${Math.min(100, Math.max(0, p.weight ?? 0))}%` }} />
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function ExportButton({ onClick }: { onClick: () => void }) {
  const t = useT()
  return (
    <button type="button" className="secondary book-export" onClick={onClick}>
      {t.real.exportCsv}
    </button>
  )
}

function Trades({
  trades,
  status,
  accounts,
  onChange,
  folded,
}: {
  trades: RealTrade[] | null | undefined
  status: ReactNode
  accounts: RealAccount[]
  onChange: () => void
  folded: boolean
}) {
  const t = useT()
  const list = trades ?? []
  const { rows, more } = useFirstRows(list)
  function exportCsv() {
    const names = new Map(accounts.map((a) => [a.id, a.name]))
    downloadCsv('tradehelper-operations.csv', [
      [t.real.date, t.real.account, t.real.operation, t.portfolio.colStock, t.real.quantity, t.real.priceShort, t.real.currency, t.real.amount, t.real.fee, t.real.tax, t.real.noteLabel],
      ...list.map((tr) => [
        tr.traded_at.slice(0, 10),
        names.get(tr.account_id) ?? '',
        t.real.tradeKinds[tr.kind],
        tr.symbol,
        tr.kind === 'dividend' ? null : tr.quantity,
        tr.price,
        tr.price_currency,
        tr.amount,
        tr.fee,
        tr.tax,
        tr.note,
      ]),
    ])
  }
  async function remove(id: number) {
    if (!window.confirm(t.real.deleteTradeConfirm)) return
    await realApi.deleteTrade(id)
    onChange()
  }
  return (
    <Section
      title={t.real.history}
      folded={folded}
      note={list.length > 0 && String(list.length)}
      action={list.length > 0 && <ExportButton onClick={exportCsv} />}
    >
      {status}
      {trades && list.length === 0 && <p className="muted">{t.real.noTrade}</p>}
      {list.length > 0 && (
        <div className="table-wrap">
          <table className="data book-dense">
            <thead>
              <tr>
                <th className="left">{t.real.date}</th>
                <th className="left">{t.real.operation}</th>
                <th className="hide-mobile">{t.real.quantity}</th>
                <th className="hide-mobile">{t.real.priceShort}</th>
                <th>{t.real.amount}</th>
                <th className="hide-mobile">{t.real.fee}</th>
                <th aria-label={t.real.delete} />
              </tr>
            </thead>
            <tbody>
              {rows.map((tr) => (
                <tr key={tr.id}>
                  <td className="left">{formatDate(tr.traded_at.slice(0, 10))}</td>
                  <td className="left">
                    <span className={`book-kind is-${tr.kind}`}>{t.real.tradeKinds[tr.kind]}</span>{' '}
                    <Link to={`/stock/${encodeURIComponent(tr.symbol)}`} title={tr.name ?? undefined}>
                      {tr.symbol}
                    </Link>
                    {tr.quantity > 0 && <div className="muted small mobile-only">× {formatQuantity(tr.quantity)}</div>}
                  </td>
                  <td className="hide-mobile">{tr.quantity ? formatQuantity(tr.quantity) : '—'}</td>
                  <td className="hide-mobile">{tr.price != null ? formatLocal(tr.price, tr.price_currency) : '—'}</td>
                  <td className={moneyIn(tr) ? 'up' : undefined}>
                    {moneyIn(tr) && '+'}
                    {formatEur(tr.kind === 'buy' ? -tr.amount : tr.amount)}
                  </td>
                  <td className="hide-mobile">{tr.fee + tr.tax ? formatEur(tr.fee + tr.tax) : '—'}</td>
                  <td className="book-remove">
                    <button
                      type="button"
                      className="link"
                      onClick={() => remove(tr.id)}
                      title={t.real.delete}
                      aria-label={`${t.real.delete} : ${t.real.tradeKinds[tr.kind]} ${tr.symbol}`}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {more}
        </div>
      )}
    </Section>
  )
}

/** A sale or a dividend brings cash in; an offered share is worth its amount without being paid. */
const moneyIn = (tr: RealTrade) => tr.kind === 'sell' || tr.kind === 'dividend'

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

/** A position's plan: its stop and target, and whether the latest price went past one. */
function PlanLine({ plan, price }: { plan: TradePlan; price: number | null }) {
  const t = useT()
  const cur = plan.currency ?? 'EUR'
  const stopHit = plan.stop != null && price != null && price <= plan.stop
  const targetHit = plan.target != null && price != null && price >= plan.target
  return (
    <div className="small plan-line" title={plan.note ?? undefined}>
      {plan.stop != null && <span className="muted">{t.real.planStopShort(formatLocal(plan.stop, cur))}</span>}
      {plan.target != null && <span className="muted">{t.real.planTargetShort(formatLocal(plan.target, cur))}</span>}
      {stopHit && <strong className="down">{t.real.stopHit}</strong>}
      {targetHit && <strong className="up">{t.real.targetHit}</strong>}
      {plan.note && <em className="muted plan-note">{plan.note}</em>}
    </div>
  )
}

/** The scoreboard of the sales in the account(s), and the latest ones. */
function Journal({ s, folded }: { s: RealSummary; folded: boolean }) {
  const t = useT()
  const j = s.journal
  const { rows, more } = useFirstRows(s.closed)
  function exportCsv() {
    downloadCsv('tradehelper-journal.csv', [
      [t.real.date, t.portfolio.colStock, t.portfolio.colPnl, '%', t.real.stopColumn],
      ...s.closed.map((c) => [
        c.day,
        c.symbol,
        Math.round(c.gain * 100) / 100,
        c.percent == null ? null : Math.round(c.percent * 100) / 100,
        c.stop_kept == null ? null : c.stop_kept ? t.real.stopKeptYes : t.real.stopKeptNo,
      ]),
    ])
  }
  if (j.trades === 0) {
    return (
      <Section title={t.real.journalTitle} folded={folded}>
        <p className="muted">{t.real.journalEmpty}</p>
      </Section>
    )
  }
  const planned = s.closed.some((c) => c.stop_kept != null)
  return (
    <Section
      title={t.real.journalTitle}
      folded={folded}
      note={t.real.journalSales(j.wins, j.trades)}
      action={<ExportButton onClick={exportCsv} />}
    >
      <div className="book-journal">
        <div>
          <Figures cells={3 + (j.average_gain != null ? 1 : 0) + (j.average_loss != null ? 1 : 0) + (j.stops > 0 ? 1 : 0)}>
            <div>
              <span className="muted">
                <Term id="winRate">{t.portfolio.journalWinRate}</Term>
              </span>
              <strong>{formatRatio(j.win_rate)}</strong>
              <span className="muted small">{t.real.journalSales(j.wins, j.trades)}</span>
            </div>
            {/* No percentage to average (a free share sold, say): no empty cell. */}
            {j.average_gain != null && (
              <div>
                <span className="muted">{t.portfolio.journalAvgGain}</span>
                <strong className={trendClass(j.average_gain)}>{formatPercent(j.average_gain)}</strong>
              </div>
            )}
            {j.average_loss != null && (
              <div>
                <span className="muted">{t.portfolio.journalAvgLoss}</span>
                <strong className={trendClass(j.average_loss)}>{formatPercent(j.average_loss)}</strong>
              </div>
            )}
            <div title={t.real.payoffHint}>
              <span className="muted">{t.real.payoff}</span>
              <strong className={j.payoff != null ? (j.payoff >= 1 ? 'up' : 'down') : undefined}>
                {j.payoff != null ? formatNumber(Math.round(j.payoff * 100) / 100) : '—'}
              </strong>
            </div>
            <div>
              <span className="muted">{t.real.worst}</span>
              <strong className={trendClass(j.worst)}>{formatEur(j.worst)}</strong>
            </div>
            {j.stops > 0 && (
              <div>
                <span className="muted">{t.real.stopsKept}</span>
                <strong className={j.stops_kept === j.stops ? 'up' : 'down'}>
                  {j.stops_kept} / {j.stops}
                </strong>
              </div>
            )}
          </Figures>
          <p className="muted small">
            {t.real.payoff} : {t.real.payoffHint}.
          </p>
        </div>
        <div className="table-wrap">
          <table className="data book-dense">
            <thead>
              <tr>
                <th className="left">{t.real.date}</th>
                <th className="left">{t.portfolio.colStock}</th>
                <th>{t.portfolio.colPnl}</th>
                <th>%</th>
                {/* No sale had a planned stop: a column of dashes says nothing. */}
                {planned && <th className="hide-mobile">{t.real.stopColumn}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => (
                <tr key={`${c.symbol}-${c.day}-${i}`}>
                  <td className="left">{formatDate(c.day)}</td>
                  <td className="left">
                    <Link to={`/stock/${encodeURIComponent(c.symbol)}`}>{c.symbol}</Link>
                  </td>
                  <td className={trendClass(c.gain)}>{formatEur(c.gain)}</td>
                  <td className={trendClass(c.percent)}>{formatPercent(c.percent)}</td>
                  {planned && (
                    <td className="hide-mobile">
                      {c.stop_kept == null ? '—' : c.stop_kept ? t.real.stopKeptYes : t.real.stopKeptNo}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {more}
        </div>
      </div>
    </Section>
  )
}

/** Realized gains and dividends by year and kind of account, to prepare the tax return. */
function TaxSummary({ rows }: { rows: TaxYear[] }) {
  const t = useT()
  if (rows.length === 0) return <p className="muted">{t.real.taxEmpty}</p>
  return (
    <>
      <div className="table-wrap">
        <table className="data book-dense book-tax">
          <thead>
            <tr>
              <th className="left">{t.real.taxYear}</th>
              <th className="left">{t.real.taxAccount}</th>
              <th className="hide-mobile">{t.real.taxGains}</th>
              <th className="hide-mobile">{t.real.taxLosses}</th>
              <th>{t.real.taxNet}</th>
              <th>{t.real.taxDividends}</th>
              <th className="hide-mobile">{t.real.taxWithheld}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.year}-${r.kind}`}>
                <td className="left">{r.year}</td>
                <td className="left">
                  {t.real.kinds[r.kind]}
                  <div className="muted small">{t.real.taxSales(r.sales)}</div>
                </td>
                <td className={`hide-mobile ${trendClass(r.gains)}`}>{formatEur(r.gains)}</td>
                <td className={`hide-mobile ${trendClass(r.losses)}`}>{formatEur(r.losses)}</td>
                <td className={trendClass(r.net)}>
                  <strong>{formatEur(r.net)}</strong>
                </td>
                <td>{formatEur(r.dividends)}</td>
                <td className="muted hide-mobile">{formatEur(r.withheld)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">{t.real.taxNote}</p>
    </>
  )
}

/** Volatility, beta, Sharpe and drawdown of the current positions, with currencies and the
 * positions that move together. The index is picked in the compare bar. */
function RiskPanel({ r }: { r: PortfolioRisk }) {
  const t = useT()
  const ratio = (n: number | null | undefined) => (n == null ? '—' : formatNumber(Math.round(n * 100) / 100))
  const share = (n: number | null | undefined) => formatPercent(n).replace('+', '') // a size, not a change
  const currencies = Object.entries(r.currencies).sort((a, b) => b[1] - a[1])
  const name = BENCHMARKS[r.benchmark] // the figures shown are for this one, even while another loads
  // The benchmark's figure over the same sessions, under the portfolio's.
  const versus = (text: string) => <span className="muted small">{t.real.riskVersus(name, text)}</span>
  const showReturn = r.annual_return != null
  return (
    <>
      {r.volatility == null ? (
        <p className="muted">{t.real.riskTooShort}</p>
      ) : (
        <Figures cells={showReturn ? 5 : 4}>
          {showReturn && <AnnualReturn r={r} />}
          <div>
            <span className="muted">{t.real.riskVolatility}</span>
            <strong>{share(r.volatility)}</strong>
            {versus(share(r.market.volatility))}
          </div>
          <div>
            <span className="muted">{t.real.riskBeta}</span>
            <strong>{ratio(r.beta)}</strong>
            <span className="muted small">{t.real.riskBetaHint(name)}</span>
          </div>
          <div>
            <span className="muted">{t.real.riskSharpe}</span>
            <strong className={trendClass(r.sharpe)}>{ratio(r.sharpe)}</strong>
            {versus(ratio(r.market.sharpe))}
          </div>
          <div>
            <span className="muted">{t.real.riskDrawdown}</span>
            <strong className={trendClass(r.max_drawdown)}>{formatPercent(r.max_drawdown)}</strong>
            {versus(formatPercent(r.market.max_drawdown))}
          </div>
        </Figures>
      )}
      <div className="book-lines">
        <p>
          <span className="muted">{t.real.riskCurrencies} </span>
          {currencies.map(([c, n]) => `${c} ${share(n)}`).join(' · ')}
        </p>
        {r.pairs.length > 0 && (
          <p>
            <span className="muted">{t.real.riskPairs} </span>
            {r.pairs
              .slice(0, 3)
              .map((p) => `${p.a} / ${p.b} ${ratio(p.correlation)}`)
              .join(' · ')}
          </p>
        )}
      </div>
      <p className="muted small">{t.real.riskNote(r.sessions)}</p>
    </>
  )
}
