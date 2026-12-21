import { useAuth } from '@clerk/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, BENCHMARKS, type AllocationSlice, type Order, type Portfolio, type Quote } from '../api'
import { OrderForm } from '../components/OrderForm'
import { PortfolioChart } from '../components/PortfolioChart'
import { CompareToggle } from '../components/QuickActions'
import { SearchBox } from '../components/SearchBox'
import { SignInPrompt } from '../components/SignInPrompt'
import { Status } from '../components/Status'
import {
  formatDate,
  formatEur,
  formatQuantity,
  formatLocal,
  formatPercent,
  formatRatio,
  formatWhen,
  trendClass,
} from '../format'
import { useApi } from '../hooks/useApi'
import { useBenchmark } from '../hooks/useBenchmark'
import { compareUrl, COMPARE_MAX } from '../hooks/useCompareList'
import { usePolling } from '../hooks/usePolling'
import { countryLabel } from '../countryGroups'
import { orderReason } from '../i18n/errors'
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import { Term } from '../components/Term'
import { sectorLabel } from '../sectors'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

export function PortfolioPage() {
  const t = useT()
  useDocumentTitle(t.portfolio.title)
  const [resetError, setResetError] = useState<string | null>(null)
  const { isLoaded, isSignedIn, userId } = useAuth()
  // Bumped after every action: reloads the summary first (it fills pending orders), then the rest.
  const [version, setVersion] = useState(0)
  const reload = () => setVersion((v) => v + 1)

  // keepPrevious: after an action the page stays on screen (and the order form keeps its
  // confirmation) while it reloads.
  // Re-valued every 3 minutes while visible: positions use intraday prices during sessions.
  const tick = usePolling(180_000, isLoaded && isSignedIn === true)
  const [benchmark] = useBenchmark() // picked in the compare bar at the bottom
  const key = isLoaded && isSignedIn ? `${userId}:${version}:${tick}:${benchmark}` : null
  const portfolio = useApi(key, () => api.portfolio(benchmark), { keepPrevious: true })
  // History and orders wait for the summary, which fills pending orders first.
  const ready = portfolio.loading ? null : key
  const history = useApi(ready, () => api.portfolioHistory(benchmark), { keepPrevious: true })
  const orders = useApi(ready, () => api.orders(), { keepPrevious: true })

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

  const p = portfolio.data

  async function reset() {
    if (
      !window.confirm(t.portfolio.resetConfirm)
    )
      return
    setResetError(null)
    try {
      await api.resetPortfolio()
      reload()
    } catch {
      setResetError(t.portfolio.resetFailed)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow page-eyebrow">{t.portfolio.eyebrow}</span>
          <h1>{t.portfolio.title}</h1>
        </div>
        <button type="button" className="secondary" onClick={reset} disabled={!p}>
          {t.portfolio.reset}
        </button>
      </div>
      <p className="muted">{t.trading.disclaimer}</p>
      {resetError && (
        <p className="status status-error" role="alert">
          {resetError}
        </p>
      )}

      <Status
        loading={portfolio.loading}
        error={portfolio.error}
        loadingText={t.portfolio.updating}
      />
      {p && (
        <>
          <Summary p={p} />
          {p.live_as_of && (
            <p className="muted small live-note">
              {t.portfolio.liveNote(formatWhen(p.live_as_of))}
            </p>
          )}

          {/* Wide screens: the order form in a column beside the chart and the positions. */}
          <div className="split-layout">
            <div className="split-main">
              <h2 className="section-title">{t.portfolio.performanceSince(formatDate(p.started_on))}</h2>
              <div className="panel">
                <Status loading={history.loading} error={history.error} />
                {history.data && <PortfolioChart history={history.data} initialCash={p.initial_cash} />}
              </div>

              <div className="section-head">
                <h2 className="section-title">{t.portfolio.positions}</h2>
                {p.positions.length > 1 && (
                  <Link className="panel-link" to={compareUrl(p.positions.slice(0, COMPARE_MAX).map((pos) => pos.symbol))}>
                    {t.portfolio.comparePositions}
                  </Link>
                )}
              </div>
              <Positions p={p} />
            </div>

            <aside className="split-side" aria-label={t.portfolio.placeOrder}>
              <h2 className="section-title">{t.portfolio.placeOrder}</h2>
              <NewOrder p={p} onPlaced={reload} />
            </aside>

            <div className="split-more">
              <h2 className="section-title">{t.portfolio.orders}</h2>
              <Status loading={orders.loading} error={orders.error} />
              {orders.data && <Orders orders={orders.data} onChange={reload} />}

              <h2 className="section-title">{t.portfolio.journalTitle}</h2>
              <Journal p={p} />

              {p.positions.length > 0 && (
                <>
                  <h2 className="section-title">{t.portfolio.allocation}</h2>
                  <div className="allocation-grid">
                    <Allocation title={t.portfolio.bySector} slices={p.allocation.sector} name={sectorLabel} />
                    <Allocation title={t.portfolio.byCountry} slices={p.allocation.country} name={countryLabel} />
                    <Allocation title={t.portfolio.byCurrency} slices={p.allocation.currency} />
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}

function Summary({ p }: { p: Portfolio }) {
  const t = useT()
  const beat =
    p.benchmark_percent == null ? null : p.pnl_percent - p.benchmark_percent
  return (
    <div className="stats">
      <div>
        <span className="muted">{t.portfolio.total}</span>
        <strong>{formatEur(p.total)}</strong>
      </div>
      <div>
        <span className="muted"><Term id="pnl">{t.portfolio.performance}</Term></span>
        <strong className={trendClass(p.pnl)}>
          {formatPercent(p.pnl_percent)} ({formatEur(p.pnl)})
        </strong>
      </div>
      <div>
        <span className="muted"><Term id="index">{t.portfolio.benchmark(BENCHMARKS[p.benchmark ?? 'sp500'])}</Term></span>
        <strong className={trendClass(p.benchmark_percent)}>{formatPercent(p.benchmark_percent)}</strong>
        {beat != null && (
          <span className={`muted small ${trendClass(beat)}`}>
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
        <span className="muted"><Term id="cash">{t.portfolio.cash}</Term></span>
        <strong>{formatEur(p.available)}</strong>
        {p.reserved > 0 && (
          <span className="muted small">{t.portfolio.reserved(formatEur(p.reserved))}</span>
        )}
        {(p.collateral ?? 0) > 0 && (
          <span className="muted small">{t.order.collateral(formatEur(p.collateral))}</span>
        )}
      </div>
      <div>
        <span className="muted">{t.portfolio.positionsValue}</span>
        <strong>{formatEur(p.positions_value)}</strong>
      </div>
      <div>
        <span className="muted"><Term id="realized">{t.portfolio.realized}</Term></span>
        <strong className={trendClass(p.realized)}>{formatEur(p.realized)}</strong>
      </div>
      <div>
        <span className="muted"><Term id="fees">{t.portfolio.fees}</Term></span>
        <strong>{formatEur(p.fees)}</strong>
      </div>
    </div>
  )
}

/** The scoreboard of the trader's sells (fees included); their reasons are in the orders' notes. */
function Journal({ p }: { p: Portfolio }) {
  const t = useT()
  const j = p.journal
  return (
    <div className="panel">
      <p className="muted beginner-only">{t.portfolio.journalIntro}</p>
      {j.trades === 0 ? (
        <p className="muted">{t.portfolio.journalEmpty}</p>
      ) : (
        <div className="stats">
          <div>
            <span className="muted">{t.portfolio.journalTrades}</span>
            <strong>{j.trades}</strong>
          </div>
          <div>
            <span className="muted"><Term id="winRate">{t.portfolio.journalWinRate}</Term></span>
            <strong>{formatRatio(j.win_rate)}</strong>
            <span className="muted small">{j.wins} / {j.trades}</span>
          </div>
          <div>
            <span className="muted">{t.portfolio.journalAvgGain}</span>
            <strong className={trendClass(j.average_gain)}>{formatPercent(j.average_gain)}</strong>
          </div>
          <div>
            <span className="muted">{t.portfolio.journalAvgLoss}</span>
            <strong className={trendClass(j.average_loss)}>{formatPercent(j.average_loss)}</strong>
          </div>
        </div>
      )}
    </div>
  )
}

function Positions({ p }: { p: Portfolio }) {
  const t = useT()
  if (p.positions.length === 0) {
    return <p className="muted">{t.portfolio.noPosition}</p>
  }
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th className="left">{t.portfolio.colStock}</th>
            <th>{t.portfolio.colQuantity}</th>
            <th className="hide-mobile"><Term id="costBasis">{t.portfolio.colCost}</Term></th>
            <th className="hide-mobile">{t.portfolio.colLast}</th>
            <th>{t.portfolio.colValue}</th>
            <th><Term id="pnl">{t.portfolio.colPnl}</Term></th>
            <th className="hide-mobile"><Term id="weight">{t.portfolio.colWeight}</Term></th>
          </tr>
        </thead>
        <tbody>
          {p.positions.map((pos) => (
            <tr key={pos.symbol}>
              <td className="left">
                <CompareToggle symbol={pos.symbol} />{' '}
                <Link to={`/stock/${encodeURIComponent(pos.symbol)}`}>{pos.symbol}</Link>{' '}
                <span className="muted">{pos.name ?? ''}</span>
              </td>
              <td>{formatQuantity(pos.quantity)}</td>
              <td className="hide-mobile">{formatEur(pos.average_cost)}</td>
              <td
                className="hide-mobile"
                title={pos.live_as_of ? t.portfolio.priceAt(formatWhen(pos.live_as_of)) : formatDate(pos.date)}
              >
                {pos.live_as_of && <span className="live-dot" aria-hidden="true" />}
                {formatEur(pos.close)}
                {pos.currency !== 'EUR' && (
                  <div className="muted small">{formatLocal(pos.close_local, pos.currency)}</div>
                )}
              </td>
              <td>{formatEur(pos.value)}</td>
              <td className={trendClass(pos.pnl)}>
                {formatEur(pos.pnl)}
                <div className="small">{formatPercent(pos.pnl_percent)}</div>
              </td>
              <td className="hide-mobile">{formatRatio(pos.weight)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function NewOrder({ p, onPlaced }: { p: Portfolio; onPlaced: () => void }) {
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
          <OrderForm quote={quote.data} held={held} onPlaced={onPlaced} />
        </>
      )}
    </div>
  )
}

function Orders({ orders, onChange }: { orders: Order[]; onChange: () => void }) {
  const t = useT()
  const [error, setError] = useState<string | null>(null)
  if (orders.length === 0) return <p className="muted">{t.portfolio.noOrder}</p>

  async function cancel(id: number) {
    setError(null)
    try {
      await api.cancelOrder(id)
      onChange()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <>
      {error && <p className="error">{error}</p>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th className="left hide-mobile">{t.portfolio.colPlaced}</th>
              <th className="left">{t.portfolio.colOrder}</th>
              <th className="hide-mobile">{t.portfolio.colAsked}</th>
              <th className="left">{t.portfolio.colStatus}</th>
              <th className="hide-mobile">{t.portfolio.colFill}</th>
              <th>{t.portfolio.colAmount}</th>
              <th className="hide-mobile" />
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="left hide-mobile">{formatDate(o.placed_on)}</td>
                <td className="left">
                  <span className={o.side === 'buy' || o.side === 'cover' ? 'up' : 'down'}>{t.trading.side[o.side]}</span>{' '}
                  {formatQuantity(o.quantity)} <Link to={`/stock/${encodeURIComponent(o.symbol)}`}>{o.symbol}</Link>
                  <div className="muted small">
                    {t.trading.type[o.type]}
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
                  <div className="muted small mobile-only">
                    {t.portfolio.placedOn(formatDate(o.placed_on))}
                    {o.price != null && ` · ${t.portfolio.askedPrice(formatLocal(o.price, o.currency))}`}
                  </div>
                </td>
                <td className="hide-mobile">{o.price != null ? formatLocal(o.price, o.currency) : '—'}</td>
                <td className="left">
                  {t.trading.status[o.status]}
                  {o.status === 'filled' && o.filled_on && (
                    <div className="muted small">{t.portfolio.filledOn(formatDate(o.filled_on))}</div>
                  )}
                  {o.reason && <div className="muted small wrap">{orderReason(o.reason)}</div>}
                  {o.status === 'pending' && (
                    <div className="mobile-only">
                      <button
                        type="button"
                        className="link"
                        aria-label={t.portfolio.cancelLabel(o.symbol)}
                        onClick={() => cancel(o.id)}
                      >
                        {t.portfolio.cancel}
                      </button>
                    </div>
                  )}
                </td>
                <td className="hide-mobile">{o.fill_price != null ? formatLocal(o.fill_price, o.currency) : '—'}</td>
                <td>
                  {o.fill_amount != null ? (
                    <>
                      {formatEur(o.fill_amount)}
                      {o.fee != null && <div className="muted small">{t.portfolio.feeLine(formatEur(o.fee))}</div>}
                    </>
                  )
                    : o.reserved != null
                      ? <span className="muted">≈ {formatEur(o.reserved)}</span>
                      : '—'}
                </td>
                <td className="hide-mobile">
                  {o.status === 'pending' && (
                    <button type="button" className="link" onClick={() => cancel(o.id)}>
                      {t.portfolio.cancel}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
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
