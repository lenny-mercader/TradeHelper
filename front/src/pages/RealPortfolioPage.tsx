import { useAuth } from '@clerk/react'
import { useState, type FormEvent } from 'react'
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
import { useT } from '../i18n/context'

const KINDS: AccountKind[] = ['pea', 'cto', 'crypto']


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
  const tax = useApi(base, () => realApi.tax(), { keepPrevious: true })
  const [benchmark] = useBenchmark() // picked in the compare bar at the bottom
  const history = useApi(key ? `${key}:${benchmark}:history` : null, () => realApi.history(selected, benchmark), {
    keepPrevious: true,
  })
  const risk = useApi(key ? `${key}:${benchmark}` : null, () => realApi.risk(selected, benchmark), { keepPrevious: true })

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
        <div className="account-bar">
        <div className="segmented account-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={selected == null} onClick={() => setSelected(null)}>
            {t.real.all}
          </button>
          {list.map((a) => (
            <button
              type="button"
              key={a.id}
              role="tab"
              aria-selected={selected === a.id}
              onClick={() => setSelected(a.id)}
            >
              {a.name} <span className="muted small">{t.real.kinds[a.kind]}</span>
            </button>
          ))}
        </div>
        {/* The account being viewed can be deleted right here (its trades go with it). */}
        {current && (
          <button type="button" className="link account-delete" onClick={remove}>
            {t.real.deleteAccount(current.name)}
          </button>
        )}
        </div>
      )}

      {list.length > 0 && (
        <>
          <Status loading={summary.loading && !summary.data} error={summary.error} />
          {summary.data && <Totals s={summary.data} risk={risk.data} />}
          {/* Wide screens: recording an operation (form, import) in a column beside the reading. */}
          <div className="split-layout">
            <div className="split-main">
              {history.data && history.data.dates.length >= 2 && (
                <>
                  <h2 className="section-title">{t.real.historyTitle}</h2>
                  <div className="panel">
                    <PortfolioChart history={history.data} benchmarkLabel={t.real.historyIndex} />
                  </div>
                </>
              )}
              <h2 className="section-title">{t.real.positions}</h2>
              {summary.data && <Positions s={summary.data} />}

              {summary.data && summary.data.positions.length > 0 && (
                <>
                  <h2 className="section-title">{t.real.riskTitle}</h2>
                  <Status loading={risk.loading && !risk.data} error={risk.error} />
                  {risk.data && <RiskPanel r={risk.data} />}
                </>
              )}
            </div>

            <aside className="split-side" aria-label={t.real.addTrade}>
              <h2 className="section-title">{t.real.addTrade}</h2>
              <RealTradeForm accounts={list} defaultAccount={selected ?? list[0].id} onSaved={reload} />

              {current && <Import account={current} onDone={reload} />}
            </aside>

            <div className="split-more">
              <h2 className="section-title">{t.real.journalTitle}</h2>
              {summary.data && <Journal s={summary.data} />}

              <h2 className="section-title">{t.real.taxTitle}</h2>
              <Status loading={tax.loading && !tax.data} error={tax.error} />
              {tax.data && <TaxSummary rows={tax.data} />}

              <h2 className="section-title">{t.real.history}</h2>
              <Status loading={trades.loading && !trades.data} error={trades.error} />
              {trades.data && <Trades trades={trades.data} accounts={list} onChange={reload} />}
            </div>
          </div>
        </>
      )}

      <h2 className="section-title">{t.real.newAccount}</h2>
      <NewAccount onCreated={(id) => (setSelected(id), reload())} />
    </>
  )
}

function Totals({ s, risk }: { s: RealSummary; risk?: PortfolioRisk }) {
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
      {/* The current positions over the last year, against the index picked above. */}
      {risk && risk.annual_return != null && (
        <div title={t.real.riskReturnHint}>
          <span className="muted">{t.real.riskReturn}</span>
          <strong className={trendClass(risk.annual_return)}>{formatPercent(risk.annual_return)}</strong>
          <span className="muted small">
            {t.real.riskVersus(BENCHMARKS[risk.benchmark], formatPercent(risk.market.annual_return))}
          </span>
        </div>
      )}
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
                <CompareToggle symbol={p.symbol} />{' '}
                <Link to={`/stock/${encodeURIComponent(p.symbol)}`}>{p.symbol}</Link>{' '}
                <span className="muted">{p.name ?? ''}</span>
                {s.plans[p.symbol] && <PlanLine plan={s.plans[p.symbol]} price={p.close_local ?? p.close} />}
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

function Trades({ trades, accounts, onChange }: { trades: RealTrade[]; accounts: RealAccount[]; onChange: () => void }) {
  const t = useT()
  if (trades.length === 0) return <p className="muted">{t.real.noTrade}</p>
  function exportCsv() {
    const names = new Map(accounts.map((a) => [a.id, a.name]))
    downloadCsv('tradehelper-operations.csv', [
      [t.real.date, t.real.account, t.real.operation, t.portfolio.colStock, t.real.quantity, t.real.priceShort, t.real.currency, t.real.amount, t.real.fee, t.real.tax, t.real.noteLabel],
      ...trades.map((tr) => [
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
    <>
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
      <p>
        <button type="button" className="secondary" onClick={exportCsv}>
          {t.real.exportCsv}
        </button>
      </p>
    </>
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
function Journal({ s }: { s: RealSummary }) {
  const t = useT()
  const j = s.journal
  if (j.trades === 0) return <p className="muted">{t.real.journalEmpty}</p>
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
  return (
    <>
      <div className="stats">
        <div>
          <span className="muted">
            <Term id="winRate">{t.portfolio.journalWinRate}</Term>
          </span>
          <strong>{formatRatio(j.win_rate)}</strong>
          <span className="muted small">{t.real.journalSales(j.wins, j.trades)}</span>
        </div>
        <div>
          <span className="muted">{t.portfolio.journalAvgGain}</span>
          <strong className={trendClass(j.average_gain)}>{formatPercent(j.average_gain)}</strong>
        </div>
        <div>
          <span className="muted">{t.portfolio.journalAvgLoss}</span>
          <strong className={trendClass(j.average_loss)}>{formatPercent(j.average_loss)}</strong>
        </div>
        <div>
          <span className="muted">{t.real.payoff}</span>
          <strong className={j.payoff != null ? (j.payoff >= 1 ? 'up' : 'down') : undefined}>
            {j.payoff != null ? formatNumber(Math.round(j.payoff * 100) / 100) : '—'}
          </strong>
          <span className="muted small">{t.real.payoffHint}</span>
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
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th className="left">{t.real.date}</th>
              <th className="left">{t.portfolio.colStock}</th>
              <th>{t.portfolio.colPnl}</th>
              <th className="hide-mobile">{t.real.stopColumn}</th>
            </tr>
          </thead>
          <tbody>
            {s.closed.slice(0, 20).map((c, i) => (
              <tr key={`${c.symbol}-${c.day}-${i}`}>
                <td className="left">{formatDate(c.day)}</td>
                <td className="left">
                  <Link to={`/stock/${encodeURIComponent(c.symbol)}`}>{c.symbol}</Link>
                </td>
                <td className={trendClass(c.gain)}>
                  {formatEur(c.gain)}
                  <div className="small">{formatPercent(c.percent)}</div>
                </td>
                <td className="hide-mobile">
                  {c.stop_kept == null ? '—' : c.stop_kept ? t.real.stopKeptYes : t.real.stopKeptNo}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        <button type="button" className="secondary" onClick={exportCsv}>
          {t.real.exportCsv}
        </button>
      </p>
    </>
  )
}

/** Realized gains and dividends by year and kind of account, to prepare the tax return. */
function TaxSummary({ rows }: { rows: TaxYear[] }) {
  const t = useT()
  if (rows.length === 0) return <p className="muted">{t.real.taxEmpty}</p>
  return (
    <>
      <div className="table-wrap">
        <table className="data">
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
                  <span className="muted small"> · {t.real.taxSales(r.sales)}</span>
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
 * positions that move together. The index is picked above the totals. */
function RiskPanel({ r }: { r: PortfolioRisk }) {
  const t = useT()
  const ratio = (n: number | null | undefined) => (n == null ? '—' : formatNumber(Math.round(n * 100) / 100))
  const share = (n: number | null | undefined) => formatPercent(n).replace('+', '') // a size, not a change
  const currencies = Object.entries(r.currencies).sort((a, b) => b[1] - a[1])
  const name = BENCHMARKS[r.benchmark] // the figures shown are for this one, even while another loads
  // The benchmark's figure over the same sessions, under the portfolio's.
  const versus = (text: string) => (
    <span className="muted small">
      {t.real.riskVersus(name, text)}
    </span>
  )
  return (
    <>
      {r.volatility == null ? (
        <p className="muted">{t.real.riskTooShort}</p>
      ) : (
        <div className="stats">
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
        </div>
      )}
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
      <p className="muted small">{t.real.riskNote(r.sessions)}</p>
    </>
  )
}
