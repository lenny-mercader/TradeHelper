import { useAuth } from '@clerk/react'
import { Link } from 'react-router'
import { api, type Mover } from '../api'
import { HeatmapPanel } from '../components/HeatmapPanel'
import { NewsSidebar } from '../components/NewsSidebar'
import { SignInPrompt } from '../components/SignInPrompt'
import { Status } from '../components/Status'
import { WatchlistSummaryPanel } from '../components/WatchlistSummaryPanel'
import { formatDate, formatEur, formatPercent, formatVolume, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useStoredState } from '../hooks/useStoredState'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

function MoversTable({ title, movers }: { title: string; movers: Mover[] }) {
  return (
    <section className="panel movers">
      <h2>{title}</h2>
      {movers.length === 0 ? (
        <p className="muted">Pas encore de données.</p>
      ) : (
        // A list, not a table: symbol and name stack on the left, price and move on the right,
        // so nothing gets cut however narrow the column is.
        <ol className="movers-list">
          {movers.map((m) => (
            <li key={m.symbol}>
              <Link to={`/stock/${encodeURIComponent(m.symbol)}`}>
                <span className="movers-id">
                  <span className="symbol">{m.symbol}</span>
                  <span className="name muted" title={m.name ?? undefined}>
                    {m.name ?? ''}
                  </span>
                </span>
                <span className="movers-figures">
                  <span className={`movers-change ${trendClass(m.change_percent)}`}>
                    {formatPercent(m.change_percent)}
                  </span>
                  <span className="muted">
                    {formatEur(m.close)} · vol. {formatVolume(m.volume)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

type HomeState = {
  newsOpen: boolean
}

// News starts open on desktop; the mobile layout below the breakpoint always starts collapsed
// regardless of this (see the check below), since it would otherwise push everything else down.
const DEFAULT_HOME_STATE: HomeState = { newsOpen: true }

export function MarketPage() {
  useDocumentTitle('Marché')
  const { isLoaded, isSignedIn, userId } = useAuth()
  const movers = useApi('movers', api.movers)
  // Keyed by user: signing in/out reloads the right list.
  const watchlist = useApi(isSignedIn ? `watchlist:${userId}` : null, api.watchlist)
  const [homeState, updateHome] = useStoredState('tradehelper:home', DEFAULT_HOME_STATE)
  // Starts collapsed on mobile regardless of the stored preference: it would otherwise push
  // everything else down a phone screen. Reacts live to resizing, not just the page load width.
  const isMobile = useMediaQuery('(max-width: 767px)')
  const newsOpen = homeState.newsOpen && !isMobile

  return (
    <>
      <header className="page-intro">
        <span className="eyebrow">Wall Street</span>
        <h1>Marché US</h1>
        {movers.data?.date && (
          <p className="muted">Séance du {formatDate(movers.data.date)}</p>
        )}
      </header>

      {/* Reopening lives right where the sidebar itself would be, not off in the page header:
          hidden on mobile too, since the sidebar never shows there (see `newsOpen` below) —
          the "Actualité" nav tab covers mobile instead. */}
      {!isMobile && !newsOpen && (
        <button
          type="button"
          className="secondary news-reopen"
          onClick={() => updateHome({ newsOpen: true })}
        >
          › Afficher l’actualité
        </button>
      )}

      <div className={`home-layout-v2${newsOpen ? '' : ' news-collapsed'}`}>
        {newsOpen && <NewsSidebar onClose={() => updateHome({ newsOpen: false })} />}

        <div className="home-center">
          <HeatmapPanel />

          <p className="muted small movers-note" id="apres-carte" tabIndex={-1}>
            Plus fortes variations de la séance aux États-Unis, parmi les actions à plus de 1 $
            ayant échangé plus de 200 000 titres (hors divisions d’actions).
          </p>
          <Status loading={movers.loading} error={movers.error} />
          {movers.data && (
            <div className="grid-2">
              <MoversTable title="Plus fortes hausses" movers={movers.data.gainers} />
              <MoversTable title="Plus fortes baisses" movers={movers.data.losers} />
            </div>
          )}
        </div>

        {isLoaded && !isSignedIn && (
          <aside className="watchlist-panel visitor-panel">
            <span className="eyebrow">Bienvenue</span>
            <h2>Vos marchés, en un coup d’œil</h2>
            <ul className="visitor-steps">
              <li>
                <Link to="/catalog">Explorer le catalogue</Link>
                <span className="muted">11 000 actions, filtrées par pays et secteur</span>
              </li>
              <li>
                <Link to="/compare">Comparer des actions</Link>
                <span className="muted">Performances, volatilité, graphiques et outils de tracé</span>
              </li>
              <li>
                <Link to="/portfolio">S’entraîner sans risque</Link>
                <span className="muted">Un portefeuille fictif de 10 000 €</span>
              </li>
            </ul>
            <SignInPrompt message="Créez un compte gratuit pour suivre vos actions et trader en argent fictif." />
          </aside>
        )}
        {isSignedIn && (
          <>
            <Status loading={watchlist.loading} error={watchlist.error} />
            {watchlist.data && <WatchlistSummaryPanel quotes={watchlist.data} />}
          </>
        )}
      </div>
    </>
  )
}
