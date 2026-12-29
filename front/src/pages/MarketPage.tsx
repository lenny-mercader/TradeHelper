import { useAuth } from '@clerk/react'
import { Link } from 'react-router'
import { api, type Mover } from '../api'
import { HeatmapPanel } from '../components/HeatmapPanel'
import { MarketStructure } from '../components/MarketStructure'
import { NewsSidebar } from '../components/NewsSidebar'
import { SignInPrompt } from '../components/SignInPrompt'
import { SessionInfo } from '../components/SessionInfo'
import { Status } from '../components/Status'
import { WatchlistSummaryPanel } from '../components/WatchlistSummaryPanel'
import { formatEur, formatPercent, formatVolume, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useStoredState } from '../hooks/useStoredState'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useT } from '../i18n/context'

function MoversTable({ title, movers }: { title: string; movers: Mover[] }) {
  const t = useT()
  return (
    <section className="panel movers">
      <h2>{title}</h2>
      {movers.length === 0 ? (
        <p className="muted">{t.market.noData}</p>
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
                    {formatEur(m.close)} · {t.market.volume} {formatVolume(m.volume)}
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
  // "Ma liste" in the right column (signed in): can be hidden to give the map more room.
  watchOpen?: boolean
}

// News starts open on desktop; the mobile layout below the breakpoint always starts collapsed
// regardless of this (see the check below), since it would otherwise push everything else down.
const DEFAULT_HOME_STATE: HomeState = { newsOpen: true }

export function MarketPage() {
  const t = useT()
  useDocumentTitle(t.market.title)
  const { isLoaded, isSignedIn, userId } = useAuth()
  const movers = useApi('movers', api.movers)
  // Keyed by user: signing in/out reloads the right list.
  const watchlist = useApi(isSignedIn ? `watchlist:${userId}` : null, api.watchlist)
  const [homeState, updateHome] = useStoredState('tradehelper:home', DEFAULT_HOME_STATE)
  // Starts collapsed on mobile regardless of the stored preference: it would otherwise push
  // everything else down a phone screen. Reacts live to resizing, not just the page load width.
  const isMobile = useMediaQuery('(max-width: 767px)')
  const newsOpen = homeState.newsOpen && !isMobile
  const watchOpen = homeState.watchOpen !== false
  const watchHidden = isSignedIn === true && !watchOpen

  return (
    <>
      {/* Only Estampe opens with a landscape. Elsewhere the map is the first visible heading. */}
      <h1 className="market-title sr-only">{t.market.title}</h1>

      {/* Reopening lives right where the sidebar itself would be, not off in the page header:
          hidden on mobile too, since the sidebar never shows there (see `newsOpen` below) —
          the "Actualité" nav tab covers mobile instead. */}
      {((!isMobile && !newsOpen) || watchHidden) && (
        <div className="home-reopen">
          {!isMobile && !newsOpen && (
            <button type="button" className="secondary news-reopen" onClick={() => updateHome({ newsOpen: true })}>
              {t.market.showNews}
            </button>
          )}
          {watchHidden && (
            <button type="button" className="secondary news-reopen" onClick={() => updateHome({ watchOpen: true })}>
              {t.market.showWatchlist}
            </button>
          )}
        </div>
      )}

      <div className={`home-layout-v2${newsOpen ? '' : ' news-collapsed'}${watchHidden ? ' watch-collapsed' : ''}`}>
        {newsOpen && <NewsSidebar onClose={() => updateHome({ newsOpen: false })} />}

        <div className="home-center">
          <HeatmapPanel />

          <p className="muted small movers-note" id="apres-carte" tabIndex={-1}>
            {t.market.moversNote}
            {movers.data?.date && (
              <>
                {' '}
                <SessionInfo date={movers.data.date} />.
              </>
            )}
          </p>
          <Status loading={movers.loading} error={movers.error} />
          {movers.data && (
            <div className="grid-2">
              <MoversTable title={t.market.gainers} movers={movers.data.gainers} />
              <MoversTable title={t.market.losers} movers={movers.data.losers} />
            </div>
          )}
          <MarketStructure />
        </div>

        {isLoaded && !isSignedIn && (
          <aside className="watchlist-panel visitor-panel">
            <span className="eyebrow">{t.market.welcome}</span>
            <h2>{t.market.welcomeTitle}</h2>
            <ul className="visitor-steps">
              <li>
                <Link to="/catalog">{t.market.exploreCatalog}</Link>
                <span className="muted">{t.market.exploreCatalogHint}</span>
              </li>
              <li>
                <Link to="/compare">{t.market.compareStocks}</Link>
                <span className="muted">{t.market.compareStocksHint}</span>
              </li>
              <li>
                <Link to="/simulator">{t.market.practice}</Link>
                <span className="muted">{t.market.practiceHint}</span>
              </li>
            </ul>
            <SignInPrompt message={t.market.signInPitch} />
          </aside>
        )}
        {isSignedIn && watchOpen && (
          <>
            <Status loading={watchlist.loading} error={watchlist.error} />
            {watchlist.data && <WatchlistSummaryPanel quotes={watchlist.data} onClose={() => updateHome({ watchOpen: false })} />}
          </>
        )}
      </div>
    </>
  )
}
