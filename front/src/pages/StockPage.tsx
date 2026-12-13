import { SignInButton, useAuth } from '@clerk/react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, type LiveQuote, type Quote } from '../api'
import { countryLabel } from '../countryGroups'
import { OrderForm } from '../components/OrderForm'
import { PriceChart } from '../components/PriceChart'
import { ProfileTabs } from '../components/ProfileTabs'
import { CompareToggle, FollowToggle } from '../components/QuickActions'
import { SimilarStocks } from '../components/SimilarStocks'
import { Status } from '../components/Status'
import {
  formatDate,
  formatEur,
  formatLocal,
  formatPercent,
  formatTime,
  formatVolume,
  trendClass,
} from '../format'
import { useApi } from '../hooks/useApi'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { usePolling } from '../hooks/usePolling'
import { markFollowed } from '../hooks/useFollowed'
import { catalogUrl } from '../links'
import { sectorLabel } from '../sectors'
import { DISCLAIMER } from '../trading'

export function StockPage() {
  const symbol = (useParams().symbol ?? '').toUpperCase()
  const { isLoaded, userId } = useAuth()
  // Keyed by user too: `followed` depends on who is signed in. Wait for Clerk to avoid a double load.
  const quote = useApi(isLoaded ? `${symbol}:${userId ?? 'anonymous'}` : null, () =>
    api.instrument(symbol),
  )
  // Wait for the quote: it triggers the first load of the history on the server.
  useDocumentTitle(quote.data ? `${quote.data.name ?? symbol} (${symbol})` : symbol)
  const history = useApi(quote.data ? symbol : null, () => api.history(symbol))
  // Intraday price, refetched every minute while the tab is visible (the server caches ~3 min).
  const tick = usePolling(60_000, quote.data !== undefined)
  const live = useApi(quote.data ? `${symbol}:${tick}` : null, () => api.live(symbol), {
    keepPrevious: true,
  })
  const profile = useApi(quote.data ? symbol : null, () => api.profile(symbol))
  // The page's own "followed" flag seeds the state shared with every other follow button.
  const followedFlag = quote.data?.followed
  useEffect(() => {
    if (followedFlag !== undefined) markFollowed(symbol, followedFlag)
  }, [symbol, followedFlag])

  // keepPrevious may still hold the previous stock's price right after navigating.
  const lq = live.data && live.data.symbol === quote.data?.symbol ? live.data : null
  const q = quote.data && lq ? withLive(quote.data, lq) : quote.data
  if (quote.error && /unknown symbol|not found|introuvable/i.test(quote.error)) {
    return (
      <div className="empty-state">
        <h1 className="empty-title">Action introuvable</h1>
        <p className="muted">
          Aucune action ne porte le symbole « {symbol} ». Cherchez-la par son nom dans la barre de
          recherche, ou parcourez le catalogue.
        </p>
        <p className="empty-actions">
          <Link className="button" to="/catalog">
            Ouvrir le catalogue
          </Link>
        </p>
      </div>
    )
  }

  return (
    <>
      <Status
        loading={quote.loading}
        error={quote.error}
        loadingText={`Chargement de ${symbol} (première ouverture : quelques secondes)…`}
      />
      {q && (
        <>
          <div className="stock-header">
            <div className="stock-title">
              <span className="eyebrow">
                {q.symbol}
                {q.exchange ? ` · ${q.exchange}` : ''}
                {q.currency ? ` · ${q.currency}` : ''}
              </span>
              <h1>{q.name ?? q.symbol}</h1>
              {profile.data && (profile.data.sector || profile.data.country) && (
                <p className="stock-tags">
                  {profile.data.sector && (
                    <Link to={catalogUrl({ sector: profile.data.sector })}>{sectorLabel(profile.data.sector)}</Link>
                  )}
                  {profile.data.country && (
                    <Link to={catalogUrl({ country: profile.data.country })}>{countryLabel(profile.data.country)}</Link>
                  )}
                </p>
              )}
              <p className="stock-price">
                <span>{formatEur(q.close)}</span>
                <span className={trendClass(q.change_percent)}>{formatPercent(q.change_percent)}</span>
                <span className="muted small stock-price-when">
                  {lq ? (
                    <>
                      {lq.recent && <span className="live-dot" aria-hidden="true" />}
                      {lq.recent ? 'En direct' : 'Dernier cours'} · {formatTime(lq.as_of)}
                    </>
                  ) : (
                    `Clôture du ${formatDate(q.date)}`
                  )}
                </span>
              </p>
            </div>
            <div className="actions">
              <FollowToggle symbol={q.symbol} variant="full" />
              <CompareToggle symbol={q.symbol} variant="full" />
            </div>
          </div>

          <div className="stats">
            {/* Repeats the price above for a stock quoted in euros (D6). */}
            {q.currency !== 'EUR' && (
              <div>
                <span className="muted">Prix en {q.currency ?? 'devise locale'}</span>
                <strong>{formatLocal(q.close_local, q.currency)}</strong>
              </div>
            )}
            <div>
              <span className="muted">Volume</span>
              <strong>{formatVolume(q.volume)}</strong>
            </div>
            <div>
              <span className="muted">Séance</span>
              <strong>{formatDate(q.date)}</strong>
            </div>
          </div>
          {lq && (
            <p className="muted small live-note">
              Cours Yahoo différé jusqu’à 15 min, actualisé chaque minute. Les ordres du
              portefeuille s’exécutent toujours sur les séances journalières.
            </p>
          )}

          <Status loading={history.loading} error={history.error} />
          {history.data && (
            <PriceChart symbol={q.symbol} currency={q.currency} history={history.data} live={lq} />
          )}

          <TradePanel quote={q} />

          <ProfileTabs profile={profile} currency={q.currency} />

          <SimilarStocks
            symbol={q.symbol}
            sector={profile.data?.sector ?? null}
            country={profile.data?.country ?? null}
          />
        </>
      )}
    </>
  )
}

/** Paper trading on this stock (signed-in users), with the shares already held. */
function TradePanel({ quote }: { quote: Quote }) {
  const { isSignedIn, userId } = useAuth()
  const [open, setOpen] = useState(false)
  // Loaded once when opened: after an order, the form keeps its confirmation on screen.
  const portfolio = useApi(open && isSignedIn ? `${userId}` : null, () => api.portfolio())
  const held = portfolio.data?.positions.find((p) => p.symbol === quote.symbol)?.quantity ?? 0

  return (
    <section className="panel order-panel">
      <div className="page-head">
        <h2>
          Trader {quote.symbol} <span className="muted small-caps">argent fictif</span>
        </h2>
        {isSignedIn && (
          <button type="button" className="secondary" onClick={() => setOpen((o) => !o)}>
            {open ? 'Fermer' : 'Acheter / vendre'}
          </button>
        )}
      </div>
      {!isSignedIn && (
        <div className="signin-prompt">
          <p className="muted">Connectez-vous pour trader cette action avec 10 000 € fictifs.</p>
          <SignInButton mode="modal">
            <button type="button" className="secondary">
              Se connecter
            </button>
          </SignInButton>
        </div>
      )}
      {open && isSignedIn && (
        <>
          <Status loading={portfolio.loading} error={portfolio.error} loadingText="Chargement du portefeuille…" />
          {portfolio.data && (
            <>
              <p className="muted order-help">
                Liquidités disponibles : {formatEur(portfolio.data.available)} ·{' '}
                <Link to="/portfolio">Voir mon portefeuille</Link>
              </p>
              <OrderForm quote={quote} held={Math.floor(held)} />
            </>
          )}
          <p className="muted small">{DISCLAIMER}</p>
        </>
      )}
    </section>
  )
}

/** The stored quote with the intraday price in place of the last close. */
function withLive(quote: Quote, live: LiveQuote): Quote {
  return {
    ...quote,
    close: live.price,
    close_local: live.price_local,
    change_percent: live.change_percent,
    date: live.session_date,
  }
}
