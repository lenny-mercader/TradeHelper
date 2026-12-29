import { useAuth } from '@clerk/react'
import { type ReactNode, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, BENCHMARKS, ORDERS_KEPT, type AllocationSlice, type Order, type OrderStatus, type Portfolio, type Quote } from '../api'
import { Figures, Positions, Section } from '../components/Book'
import { OrderForm } from '../components/OrderForm'
import { PortfolioActions, PortfolioBar } from '../components/PortfolioBar'
import { PortfolioChart } from '../components/PortfolioChart'
import { PortfolioComparison } from '../components/PortfolioComparison'
import { SearchBox } from '../components/SearchBox'
import { SignInPrompt } from '../components/SignInPrompt'
import { Status } from '../components/Status'
import { Term } from '../components/Term'
import { countryLabel } from '../countryGroups'
import { formatDate, formatEur, formatHeadline, formatLocal, formatPercent, formatQuantity, formatRatio, formatWhen, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { useBenchmark } from '../hooks/useBenchmark'
import { compareUrl, COMPARE_MAX } from '../hooks/useCompareList'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useFirstRows } from '../hooks/useFirstRows'
import { usePolling } from '../hooks/usePolling'
import { usePortfolios } from '../hooks/usePortfolios'
import { useProMode } from '../hooks/useProMode'
import { useT } from '../i18n/context'
import { orderReason } from '../i18n/errors'
import { intlTag } from '../i18n/locale'
import { sectorLabel } from '../sectors'

/** The simulator: made-up money invested at real prices, in one or several portfolios. */
export function PortfolioPage() {
  const t = useT()
  useDocumentTitle(t.portfolio.title)
  const { isLoaded, isSignedIn, userId } = useAuth()
  if (!isLoaded) return null
  if (!isSignedIn) {
    return (
      <>
        <header className="page-intro">
          <span className="eyebrow">{t.portfolio.eyebrow}</span>
          <h1>{t.portfolio.title}</h1>
        </header>
        <SignInPrompt
          title={t.portfolio.pitchTitle}
          message={t.portfolio.pitch}
          points={t.portfolio.pitchPoints}
        />
        <p className="muted small welcome-footnote">{t.trading.disclaimer}</p>
      </>
    )
  }
  return <Simulator userId={userId} />
}

/** Same page as the real portfolio's: the value and the curve first, then the details, folded in simple mode. */
export function Simulator({ userId }: { userId: string }) {
  const t = useT()
  const pro = useProMode()
  // The order form; until the user opens or closes it, open only while there is nothing else to show.
  const [ordering, setOrdering] = useState<boolean | null>(null)
  // Bumped after every action: reloads the summary first (it fills pending orders), then the rest.
  const [version, setVersion] = useState(0)
  const reload = () => setVersion((v) => v + 1)
  const portfolios = usePortfolios(userId, version)
  const { id } = portfolios
  // The portfolios side by side, in the address: the browser's back button leaves it.
  const [params, setParams] = useSearchParams()
  const comparing = params.has('compare') && portfolios.all.length > 1
  // Another portfolio: the order form opens or not by what that one holds.
  function show(next: number | null) {
    portfolios.choose(next)
    setOrdering(null)
    if (comparing) setParams({})
  }

  // keepPrevious: after an action the page stays on screen (and the order form keeps its
  // confirmation) while it reloads.
  // Re-valued every 3 minutes while visible: positions use intraday prices during sessions.
  const tick = usePolling(180_000, true)
  const [benchmark] = useBenchmark() // picked in the compare bar at the bottom
  const key = `${userId}:${id}:${version}:${tick}:${benchmark}`
  const portfolio = useApi(comparing ? null : key, () => api.portfolio(benchmark, id), { keepPrevious: true })
  // History and orders wait for the summary, which fills pending orders first.
  const ready = comparing || portfolio.loading ? null : key
  const history = useApi(ready, () => api.portfolioHistory(benchmark, id), { keepPrevious: true })
  const orders = useApi(ready, () => api.orders(id), { keepPrevious: true })

  const p = portfolio.data
  const formOpen = ordering ?? (p != null && p.positions.length === 0 && orders.data?.length === 0)
  const curveLoading = p != null && !history.data && !history.error
  const hasCurve = history.data != null && history.data.dates.length >= 2

  return (
    <div className={`book is-single is-sim${comparing ? ' is-comparing' : ''}`}>
      <header className="book-head">
        <div className="book-id">
          {pro && <span className="eyebrow page-eyebrow">{t.portfolio.eyebrow}</span>}
          <div className="book-headline">
            <h1>{t.portfolio.title}</h1>
            {p && (
              <div className="book-quote">
                <p className="book-value">
                  <strong>{formatHeadline(p.total)}</strong>
                  <span className="book-gains">
                    <span className={`book-gain ${trendClass(p.pnl)}`}>
                      {p.pnl > 0 && '+'}
                      {formatEur(p.pnl)} · {formatPercent(p.pnl_percent)}
                    </span>
                    <span className="muted small">{t.portfolio.performanceSince(formatDate(p.started_on))}</span>
                  </span>
                </p>
              </div>
            )}
          </div>
        </div>
        {p && (
          <button
            type="button"
            className={`book-record${formOpen ? ' secondary' : ''}`}
            aria-expanded={formOpen}
            onClick={() => setOrdering(!formOpen)}
          >
            {formOpen ? t.real.close : t.portfolio.placeOrder}
          </button>
        )}
      </header>

      {portfolios.current && (
        <PortfolioBar
          all={portfolios.all}
          current={portfolios.current}
          comparing={comparing}
          onCompare={() => setParams(comparing ? {} : { compare: '1' })}
          onChoose={show}
          onCreated={(created) => (show(created), reload())}
        />
      )}
      {comparing && (
        <PortfolioComparison
          items={portfolios.all}
          benchmark={benchmark}
          refreshKey={`${userId}:${version}:${tick}`}
          pro={pro}
          onOpen={show}
        />
      )}
      <Status loading={portfolio.loading && !p} error={portfolio.error} loadingText={t.portfolio.updating} />
      {p && (
        <>
          {formOpen && (
            <section className="book-forms" aria-label={t.portfolio.placeOrder}>
              <div>
                <h2 className="section-title">{t.portfolio.placeOrder}</h2>
                {/* Kept open after an order, for its confirmation. */}
                <NewOrder key={id} p={p} portfolio={id} onPlaced={() => (setOrdering(true), reload())} />
              </div>
            </section>
          )}

          <Status loading={false} error={history.error} />
          <div className={`book-first${hasCurve || curveLoading ? '' : ' no-curve'}`}>
            {curveLoading && (
              <section className="panel book-curve is-loading" aria-busy="true">
                <div className="perf-chart-plot" />
              </section>
            )}
            {history.data && (
              <section className={hasCurve ? 'panel book-curve' : 'panel'}>
                <h2 className="sr-only">{t.portfolio.performance}</h2>
                <PortfolioChart history={history.data} initialCash={p.initial_cash} compact />
              </section>
            )}
            <Totals p={p} pro={pro} />
          </div>

          <Positions
            positions={p.positions}
            pro={pro}
            empty={t.portfolio.noPosition}
            live
            action={
              p.positions.length > 1 && (
                <Link className="panel-link" to={compareUrl(p.positions.slice(0, COMPARE_MAX).map((pos) => pos.symbol))}>
                  {t.portfolio.comparePositions}
                </Link>
              )
            }
          />

          <div className={pro ? undefined : 'book-folds'}>
            {p.positions.length > 0 && (
              <Section title={t.portfolio.allocation} folded={!pro} note={topSector(p, t.portfolio.unknown)}>
                <div className="book-allocation">
                  <Allocation title={t.portfolio.bySector} slices={p.allocation.sector} name={sectorLabel} />
                  <Allocation title={t.portfolio.byCountry} slices={p.allocation.country} name={countryLabel} />
                  <Allocation title={t.portfolio.byCurrency} slices={p.allocation.currency} />
                </div>
              </Section>
            )}
            <Orders
              // Remounted once loaded: a pending order unfolds the list in simple mode.
              key={orders.data ? 'orders' : 'loading'}
              orders={orders.data}
              status={<Status loading={orders.loading && !orders.data} error={orders.error} />}
              onChange={reload}
              folded={!pro}
            />
            <Journal p={p} folded={!pro} />
          </div>

          <footer className="book-foot">
            {portfolios.current && (
              <PortfolioActions
                key={portfolios.current.id}
                current={portfolios.current}
                alone={portfolios.all.length === 1}
                initialCash={formatEur(portfolios.current.initial_cash)}
                onChange={reload}
                onReset={() => (setOrdering(null), reload())}
                onDeleted={() => (show(null), reload())}
              />
            )}
            <p className="muted small">
              {t.trading.disclaimer}
              {p.live_as_of && ` ${t.portfolio.liveNote(formatWhen(p.live_as_of))}`}
            </p>
          </footer>
        </>
      )}
    </div>
  )
}

/** The headline of the folded allocation: the heaviest sector. */
function topSector(p: Portfolio, unknown: string) {
  const top = p.allocation.sector.toSorted((a, b) => b.percent - a.percent)[0]
  return top && `${top.label === 'Unknown' ? unknown : sectorLabel(top.label)} ${formatRatio(top.percent)}`
}

/** What the head does not already say. Simple mode: realized gains and fees are in the journal. */
function Totals({ p, pro }: { p: Portfolio; pro: boolean }) {
  const t = useT()
  const beat = p.benchmark_percent == null ? null : p.pnl_percent - p.benchmark_percent
  return (
    <Figures cells={pro ? 5 : 3} className="book-totals sim-totals">
      <div>
        <span className="muted">
          <Term id="index">{t.portfolio.benchmark(BENCHMARKS[p.benchmark ?? 'sp500'])}</Term>
        </span>
        <strong className={trendClass(p.benchmark_percent)}>{formatPercent(p.benchmark_percent)}</strong>
        {beat != null && (
          <span className={`small ${trendClass(beat)}`}>
            {Math.abs(beat) < 0.05
              ? t.portfolio.even
              : (beat > 0 ? t.portfolio.better : t.portfolio.worse)(
                  t.portfolio.points(
                    Math.abs(beat).toLocaleString(intlTag(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
                    Math.abs(beat) >= 2,
                  ),
                )}
          </span>
        )}
      </div>
      <div>
        <span className="muted">
          <Term id="cash">{t.portfolio.cash}</Term>
        </span>
        <strong>{formatEur(p.available)}</strong>
        {(p.reserved > 0 || (p.collateral ?? 0) > 0) && (
          <span className="muted small">
            {p.reserved > 0 && t.portfolio.reserved(formatEur(p.reserved))}
            {p.reserved > 0 && (p.collateral ?? 0) > 0 && ' · '}
            {(p.collateral ?? 0) > 0 && t.order.collateral(formatEur(p.collateral))}
          </span>
        )}
      </div>
      <div>
        <span className="muted">{t.portfolio.positionsValue}</span>
        <strong>{formatEur(p.positions_value)}</strong>
      </div>
      {pro && <Realized p={p} />}
    </Figures>
  )
}

function Realized({ p }: { p: Portfolio }) {
  const t = useT()
  return (
    <>
      <div>
        <span className="muted">
          <Term id="realized">{t.portfolio.realized}</Term>
        </span>
        <strong className={trendClass(p.realized)}>{formatEur(p.realized)}</strong>
      </div>
      <div>
        <span className="muted">
          <Term id="fees">{t.portfolio.fees}</Term>
        </span>
        <strong>{formatEur(p.fees)}</strong>
      </div>
    </>
  )
}

/** The scoreboard of the trader's sells (fees included); their reasons are in the orders' notes. */
function Journal({ p, folded }: { p: Portfolio; folded: boolean }) {
  const t = useT()
  const j = p.journal
  return (
    <Section title={t.portfolio.journalTitle} folded={folded} note={j.trades > 0 && t.real.journalSales(j.wins, j.trades)}>
      {folded && <p className="muted small">{t.portfolio.journalIntro}</p>}
      {folded && (
        <Figures cells={2}>
          <Realized p={p} />
        </Figures>
      )}
      {j.trades === 0 ? (
        <p className="muted">{t.portfolio.journalEmpty}</p>
      ) : (
        <Figures cells={2 + (j.average_gain != null ? 1 : 0) + (j.average_loss != null ? 1 : 0)}>
          <div>
            <span className="muted">{t.portfolio.journalTrades}</span>
            <strong>{j.trades}</strong>
          </div>
          <div>
            <span className="muted">
              <Term id="winRate">{t.portfolio.journalWinRate}</Term>
            </span>
            <strong>{formatRatio(j.win_rate)}</strong>
            <span className="muted small">
              {j.wins} / {j.trades}
            </span>
          </div>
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
        </Figures>
      )}
    </Section>
  )
}

function NewOrder({ p, portfolio, onPlaced }: { p: Portfolio; portfolio: number | null; onPlaced: () => void }) {
  const t = useT()
  const [symbol, setSymbol] = useState<string | null>(null)
  const quote = useApi<Quote>(symbol, () => api.instrument(symbol!))
  const held = p.positions.find((pos) => pos.symbol === quote.data?.symbol)?.quantity ?? 0
  return (
    <div className="panel">
      <SearchBox
        placeholder={t.portfolio.orderSearch}
        onSelect={(r) => setSymbol(r.symbol)}
      />
      <Status
        loading={quote.loading}
        error={quote.error}
        loadingText={t.stock.loading(symbol ?? '')}
      />
      {quote.data && (
        <>
          <h3 className="order-title">
            {quote.data.symbol} <span className="muted">{quote.data.name ?? ''}</span>
          </h3>
          <OrderForm quote={quote.data} held={held} portfolio={portfolio} onPlaced={onPlaced} />
        </>
      )}
    </div>
  )
}

const STATUSES: OrderStatus[] = ['pending', 'filled', 'cancelled', 'rejected']

function Orders({
  orders,
  status,
  onChange,
  folded,
}: {
  orders: Order[] | null | undefined
  status: ReactNode
  onChange: () => void
  folded: boolean
}) {
  const t = useT()
  const [error, setError] = useState<string | null>(null)
  const list = orders ?? []
  const [only, setOnly] = useState<OrderStatus | null>(null) // null: every status
  const kept = only ? list.filter((o) => o.status === only) : list
  const { rows, more } = useFirstRows(kept)
  const count = (status: OrderStatus) => list.filter((o) => o.status === status).length
  const pending = count('pending')

  async function cancel(id: number) {
    setError(null)
    try {
      await api.cancelOrder(id)
      onChange()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const cancelButton = (o: Order) => (
    <button type="button" className="link" aria-label={t.portfolio.cancelLabel(o.symbol)} onClick={() => cancel(o.id)}>
      {t.portfolio.cancel}
    </button>
  )

  return (
    <Section
      title={t.portfolio.orders}
      folded={folded}
      startOpen={pending > 0}
      note={list.length > 0 && (pending > 0 ? `${t.trading.status.pending} : ${pending}` : String(list.length))}
    >
      {status}
      {orders && list.length === 0 && <p className="muted">{t.portfolio.noOrder}</p>}
      {error && <p className="error">{error}</p>}
      {list.length > 0 && (
        <div className="segmented order-filter" role="group" aria-label={t.portfolio.orderFilter}>
          <button type="button" aria-pressed={only === null} onClick={() => setOnly(null)}>
            {t.portfolio.allOrders}
          </button>
          {STATUSES.map((status) => {
            const n = count(status)
            return (
              <button type="button" key={status} aria-pressed={only === status} onClick={() => setOnly(status)}>
                {t.trading.status[status]} <span className="order-count">{n < ORDERS_KEPT ? n : `${ORDERS_KEPT}+`}</span>
              </button>
            )
          })}
        </div>
      )}
      {list.length > 0 && kept.length === 0 && <p className="muted">{t.portfolio.noOrderWith}</p>}
      {kept.length > 0 && (
        <div className="table-wrap">
          <table className="data book-dense book-orders">
            <thead>
              <tr>
                <th className="left hide-mobile">{t.portfolio.colPlaced}</th>
                <th className="left">{t.portfolio.colOrder}</th>
                <th className="left">{t.portfolio.colStatus}</th>
                <th className="hide-mobile">{t.portfolio.colFill}</th>
                <th>{t.portfolio.colAmount}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id}>
                  <td className="left hide-mobile">{formatDate(o.placed_on)}</td>
                  <td className="left">
                    <span className={`book-kind is-${o.side}`}>{t.trading.side[o.side]}</span> {formatQuantity(o.quantity)}{' '}
                    <Link to={`/stock/${encodeURIComponent(o.symbol)}`} title={o.name ?? undefined}>
                      {o.symbol}
                    </Link>
                    <div className="muted small">
                      {t.trading.type[o.type]}
                      {o.price != null && ` · ${t.portfolio.askedPrice(formatLocal(o.price, o.currency))}`}
                      {o.parent_id != null && ` · ${t.order.exitOf}`}
                    </div>
                    {(o.stop_loss != null || o.take_profit != null) && (
                      <div className="muted small">
                        {o.stop_loss != null && `${t.order.exitStop} ${formatLocal(o.stop_loss, o.currency)}`}
                        {o.stop_loss != null && o.take_profit != null && ' · '}
                        {o.take_profit != null && `${t.order.exitTarget} ${formatLocal(o.take_profit, o.currency)}`}
                      </div>
                    )}
                    {o.note && <div className="small wrap order-note-text">« {o.note} »</div>}
                    <div className="muted small mobile-only">{t.portfolio.placedOn(formatDate(o.placed_on))}</div>
                  </td>
                  <td className="left">
                    {t.trading.status[o.status]}
                    {o.status === 'filled' && o.filled_on && (
                      <div className="muted small">{t.portfolio.filledOn(formatDate(o.filled_on))}</div>
                    )}
                    {o.reason && <div className="muted small wrap">{orderReason(o.reason)}</div>}
                    {o.status === 'pending' && <div>{cancelButton(o)}</div>}
                  </td>
                  <td className="hide-mobile">{o.fill_price != null ? formatLocal(o.fill_price, o.currency) : '—'}</td>
                  <td>
                    {o.fill_amount != null ? (
                      <>
                        {formatEur(o.fill_amount)}
                        {o.fee != null && <div className="muted small">{t.portfolio.feeLine(formatEur(o.fee))}</div>}
                      </>
                    ) : o.reserved != null ? (
                      <span className="muted">≈ {formatEur(o.reserved)}</span>
                    ) : (
                      '—'
                    )}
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

function Allocation({
  title,
  slices,
  name = (label) => label,
}: {
  title: string
  slices: AllocationSlice[]
  /** Words the server's English label (sector, country) in the site's language. */
  name?: (label: string) => string
}) {
  const t = useT()
  return (
    <div className="panel">
      <h3>{title}</h3>
      {slices.map((s) => (
        <div key={s.label} className="allocation-row">
          <span>{s.label === 'Unknown' ? t.portfolio.unknown : name(s.label)}</span>
          <span className="allocation-bar">
            <span style={{ width: `${s.percent}%` }} />
          </span>
          <span className="allocation-value">{formatRatio(s.percent)}</span>
        </div>
      ))}
    </div>
  )
}
