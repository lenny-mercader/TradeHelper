import { useAuth } from '@clerk/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, type AllocationSlice, type Order, type Portfolio, type Quote } from '../api'
import { OrderForm } from '../components/OrderForm'
import { PortfolioChart } from '../components/PortfolioChart'
import { SearchBox } from '../components/SearchBox'
import { SignInPrompt } from '../components/SignInPrompt'
import { Status } from '../components/Status'
import {
  formatDate,
  formatEur,
  formatLocal,
  formatPercent,
  formatRatio,
  formatTime,
  trendClass,
} from '../format'
import { useApi } from '../hooks/useApi'
import { compareUrl, COMPARE_MAX } from '../hooks/useCompareList'
import { usePolling } from '../hooks/usePolling'
import { DISCLAIMER, SIDE_LABEL, STATUS_LABEL, TYPE_LABEL } from '../trading'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 })

export function PortfolioPage() {
  useDocumentTitle('Portefeuille')
  const [resetError, setResetError] = useState<string | null>(null)
  const { isLoaded, isSignedIn, userId } = useAuth()
  // Bumped after every action: reloads the summary first (it fills pending orders), then the rest.
  const [version, setVersion] = useState(0)
  const reload = () => setVersion((v) => v + 1)

  // keepPrevious: after an action the page stays on screen (and the order form keeps its
  // confirmation) while it reloads.
  // Re-valued every 3 minutes while visible: positions use intraday prices during sessions.
  const tick = usePolling(180_000, isLoaded && isSignedIn === true)
  const key = isLoaded && isSignedIn ? `${userId}:${version}:${tick}` : null
  const portfolio = useApi(key, () => api.portfolio(), { keepPrevious: true })
  // History and orders wait for the summary, which fills pending orders first.
  const ready = portfolio.loading ? null : key
  const history = useApi(ready, () => api.portfolioHistory(), { keepPrevious: true })
  const orders = useApi(ready, () => api.orders(), { keepPrevious: true })

  if (!isLoaded) return null
  if (!isSignedIn) {
    return (
      <>
        <header className="page-intro">
          <span className="eyebrow">Argent fictif</span>
          <h1>Portefeuille</h1>
        </header>
        <SignInPrompt
          title="Investissez sans risquer un euro"
          message="Un portefeuille fictif de 10 000 € pour tester vos idées sur les vrais cours."
          points={[
            "Achetez et vendez n’importe quelle action du catalogue",
            "Suivez la valeur, les plus-values et la répartition",
            "Comparez votre performance au S&P 500",
          ]}
        />
        <p className="muted small welcome-footnote">{DISCLAIMER}</p>
      </>
    )
  }

  const p = portfolio.data

  async function reset() {
    if (
      !window.confirm(
        'Réinitialiser le portefeuille ? Toutes les positions et tous les ordres seront ' +
          'effacés, et vous repartirez de 10 000 €. C’est définitif.',
      )
    )
      return
    setResetError(null)
    try {
      await api.resetPortfolio()
      reload()
    } catch {
      setResetError('La réinitialisation a échoué, le portefeuille n’a pas changé. Réessayez dans un moment.')
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow page-eyebrow">Argent fictif</span>
          <h1>Portefeuille</h1>
        </div>
        <button type="button" className="secondary" onClick={reset} disabled={!p}>
          Repartir de 10 000 €
        </button>
      </div>
      <p className="muted">{DISCLAIMER}</p>
      {resetError && (
        <p className="status status-error" role="alert">
          {resetError}
        </p>
      )}

      <Status
        loading={portfolio.loading}
        error={portfolio.error}
        loadingText="Mise à jour du portefeuille…"
      />
      {p && (
        <>
          <Summary p={p} />
          {p.live_as_of && (
            <p className="muted small live-note">
              Valorisé avec les cours de {formatTime(p.live_as_of)} (Yahoo, différé jusqu’à 15 min),
              actualisé toutes les 3 minutes.
            </p>
          )}

          <h2 className="section-title">Performance depuis le {formatDate(p.started_on)}</h2>
          <div className="panel">
            <Status loading={history.loading} error={history.error} />
            {history.data && <PortfolioChart history={history.data} initialCash={p.initial_cash} />}
          </div>

          <div className="section-head">
            <h2 className="section-title">Positions</h2>
            {p.positions.length > 1 && (
              <Link className="panel-link" to={compareUrl(p.positions.slice(0, COMPARE_MAX).map((pos) => pos.symbol))}>
                Comparer mes positions →
              </Link>
            )}
          </div>
          <Positions p={p} />

          <h2 className="section-title">Passer un ordre</h2>
          <NewOrder p={p} onPlaced={reload} />

          <h2 className="section-title">Ordres</h2>
          <Status loading={orders.loading} error={orders.error} />
          {orders.data && <Orders orders={orders.data} onChange={reload} />}

          {p.positions.length > 0 && (
            <>
              <h2 className="section-title">Répartition des positions</h2>
              <div className="allocation-grid">
                <Allocation title="Secteur" slices={p.allocation.sector} />
                <Allocation title="Pays" slices={p.allocation.country} />
                <Allocation title="Devise" slices={p.allocation.currency} />
              </div>
            </>
          )}
        </>
      )}
    </>
  )
}

function Summary({ p }: { p: Portfolio }) {
  const beat =
    p.benchmark_percent == null ? null : p.pnl_percent - p.benchmark_percent
  return (
    <div className="stats">
      <div>
        <span className="muted">Valeur totale</span>
        <strong>{formatEur(p.total)}</strong>
      </div>
      <div>
        <span className="muted">Performance</span>
        <strong className={trendClass(p.pnl)}>
          {formatPercent(p.pnl_percent)} ({formatEur(p.pnl)})
        </strong>
      </div>
      <div>
        <span className="muted">S&amp;P 500 sur la période</span>
        <strong className={trendClass(p.benchmark_percent)}>{formatPercent(p.benchmark_percent)}</strong>
        {beat != null && (
          <span className={`muted small ${trendClass(beat)}`}>
            {Math.abs(beat) < 0.005
              ? 'À égalité avec l’indice'
              : `${beat > 0 ? 'Tu fais mieux de ' : 'Tu fais moins bien de '}${formatRatio(Math.abs(beat))}`}
          </span>
        )}
      </div>
      <div>
        <span className="muted">Liquidités disponibles</span>
        <strong>{formatEur(p.available)}</strong>
        {p.reserved > 0 && (
          <span className="muted small">{formatEur(p.reserved)} réservés par des ordres</span>
        )}
      </div>
      <div>
        <span className="muted">Valeur des positions</span>
        <strong>{formatEur(p.positions_value)}</strong>
      </div>
      <div>
        <span className="muted">Plus-values réalisées</span>
        <strong className={trendClass(p.realized)}>{formatEur(p.realized)}</strong>
      </div>
    </div>
  )
}

function Positions({ p }: { p: Portfolio }) {
  if (p.positions.length === 0) {
    return <p className="muted">Aucune position pour l’instant : passez votre premier ordre ci-dessous.</p>
  }
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th className="left">Action</th>
            <th>Quantité</th>
            <th className="hide-mobile">Prix de revient</th>
            <th className="hide-mobile">Dernier cours</th>
            <th>Valeur</th>
            <th>+/- value</th>
            <th className="hide-mobile">Poids</th>
          </tr>
        </thead>
        <tbody>
          {p.positions.map((pos) => (
            <tr key={pos.symbol}>
              <td className="left">
                <Link to={`/stock/${encodeURIComponent(pos.symbol)}`}>{pos.symbol}</Link>{' '}
                <span className="muted">{pos.name ?? ''}</span>
              </td>
              <td>{number.format(pos.quantity)}</td>
              <td className="hide-mobile">{formatEur(pos.average_cost)}</td>
              <td
                className="hide-mobile"
                title={pos.live_as_of ? `Cours de ${formatTime(pos.live_as_of)}` : formatDate(pos.date)}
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
  const [symbol, setSymbol] = useState<string | null>(null)
  const quote = useApi<Quote>(symbol, () => api.instrument(symbol!))
  const held = p.positions.find((pos) => pos.symbol === quote.data?.symbol)?.quantity ?? 0
  return (
    <div className="panel">
      <SearchBox
        placeholder="Action à acheter ou à vendre…"
        onSelect={(r) => setSymbol(r.symbol)}
      />
      <Status
        loading={quote.loading}
        error={quote.error}
        loadingText={`Chargement de ${symbol} (première ouverture : quelques secondes)…`}
      />
      {quote.data && (
        <>
          <h3 className="order-title">
            {quote.data.symbol} <span className="muted">{quote.data.name ?? ''}</span>
          </h3>
          <OrderForm quote={quote.data} held={Math.floor(held)} onPlaced={onPlaced} />
        </>
      )}
    </div>
  )
}

function Orders({ orders, onChange }: { orders: Order[]; onChange: () => void }) {
  const [error, setError] = useState<string | null>(null)
  if (orders.length === 0) return <p className="muted">Aucun ordre pour l’instant.</p>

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
              <th className="left hide-mobile">Passé le</th>
              <th className="left">Ordre</th>
              <th className="hide-mobile">Prix demandé</th>
              <th className="left">Statut</th>
              <th className="hide-mobile">Prix d’exécution</th>
              <th>Montant</th>
              <th className="hide-mobile" />
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="left hide-mobile">{formatDate(o.placed_on)}</td>
                <td className="left">
                  <span className={o.side === 'buy' ? 'up' : 'down'}>{SIDE_LABEL[o.side]}</span>{' '}
                  {o.quantity} <Link to={`/stock/${encodeURIComponent(o.symbol)}`}>{o.symbol}</Link>
                  <div className="muted small">{TYPE_LABEL[o.type]}</div>
                  <div className="muted small mobile-only">
                    Passé le {formatDate(o.placed_on)}
                    {o.price != null && ` · prix demandé ${formatLocal(o.price, o.currency)}`}
                  </div>
                </td>
                <td className="hide-mobile">{o.price != null ? formatLocal(o.price, o.currency) : '—'}</td>
                <td className="left">
                  {STATUS_LABEL[o.status]}
                  {o.status === 'filled' && o.filled_on && (
                    <div className="muted small">le {formatDate(o.filled_on)}</div>
                  )}
                  {o.reason && <div className="muted small wrap">{o.reason}</div>}
                  {o.status === 'pending' && (
                    <div className="mobile-only">
                      <button
                        type="button"
                        className="link"
                        aria-label={`Annuler l’ordre sur ${o.symbol}`}
                        onClick={() => cancel(o.id)}
                      >
                        Annuler
                      </button>
                    </div>
                  )}
                </td>
                <td className="hide-mobile">{o.fill_price != null ? formatLocal(o.fill_price, o.currency) : '—'}</td>
                <td>
                  {o.fill_amount != null
                    ? formatEur(o.fill_amount)
                    : o.reserved != null
                      ? <span className="muted">≈ {formatEur(o.reserved)}</span>
                      : '—'}
                </td>
                <td className="hide-mobile">
                  {o.status === 'pending' && (
                    <button type="button" className="link" onClick={() => cancel(o.id)}>
                      Annuler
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

function Allocation({ title, slices }: { title: string; slices: AllocationSlice[] }) {
  return (
    <div className="panel">
      <h3>{title}</h3>
      {slices.map((s) => (
        <div key={s.label} className="allocation-row">
          <span>{s.label}</span>
          <span className="allocation-bar">
            <span style={{ width: `${s.percent}%` }} />
          </span>
          <span className="allocation-value">{formatRatio(s.percent)}</span>
        </div>
      ))}
    </div>
  )
}
