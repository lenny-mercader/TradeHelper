import { useRef } from 'react'
import { Show, SignInButton, SignUpButton, UserButton } from '@clerk/react'
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router'
import { CompareTray } from './components/CompareTray'
import { SearchBox } from './components/SearchBox'
import { ServerWakeNotice } from './components/ServerWakeNotice'
import { useCompareList } from './hooks/useCompareList'
import { useDocumentTitle } from './hooks/useDocumentTitle'
import { useRouteFocus } from './hooks/useRouteFocus'
import { useServerWake } from './hooks/useServerWake'
import { CatalogPage } from './pages/CatalogPage'
import { ComparePage } from './pages/ComparePage'
import { MarketPage } from './pages/MarketPage'
import { NewsPage } from './pages/NewsPage'
import { PortfolioPage } from './pages/PortfolioPage'
import { StockPage } from './pages/StockPage'
import { WatchlistPage } from './pages/WatchlistPage'

function App() {
  const navigate = useNavigate()
  // Checked once per page load: the free-tier API may be asleep (see useServerWake).
  const server = useServerWake()
  const compare = useCompareList()
  const mainRef = useRef<HTMLElement>(null)
  useRouteFocus(mainRef)

  return (
    <>
      <a className="skip-link" href="#contenu">
        Aller au contenu
      </a>
      <header className="topbar">
        <Link to="/" className="brand">
          Trade<em>Helper</em>
        </Link>
        <nav aria-label="Sections">
          <NavLink to="/" end>
            Marché
          </NavLink>
          <NavLink to="/catalog">Catalogue</NavLink>
          <NavLink to="/compare">
            Comparer
            {compare.symbols.length > 0 && (
              <span className="nav-count">
                {compare.symbols.length}
                <span className="sr-only"> actions sélectionnées</span>
              </span>
            )}
          </NavLink>
          <NavLink to="/news">Actualité</NavLink>
          <span className="nav-divider" aria-hidden="true" />
          <NavLink to="/watchlist">Ma liste</NavLink>
          <NavLink to="/portfolio">Portefeuille</NavLink>
        </nav>
        <SearchBox shortcut onSelect={(r) => navigate(`/stock/${encodeURIComponent(r.symbol)}`)} />
        <div className="account">
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button type="button" className="secondary">
                Se connecter
              </button>
            </SignInButton>
            <SignUpButton mode="modal">
              <button type="button">S’inscrire</button>
            </SignUpButton>
          </Show>
          <Show when="signed-in">
            <UserButton />
          </Show>
        </div>
      </header>

      <main id="contenu" ref={mainRef} tabIndex={-1}>
        {server.state === 'ready' ? (
          <Routes>
            <Route path="/" element={<MarketPage />} />
            <Route path="/watchlist" element={<WatchlistPage />} />
            <Route path="/portfolio" element={<PortfolioPage />} />
            <Route path="/stock/:symbol" element={<StockPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/catalog" element={<CatalogPage />} />
            <Route path="/news" element={<NewsPage />} />
            <Route
              path="*"
              element={<NotFound />}
            />
          </Routes>
        ) : (
          <ServerWakeNotice state={server.state} onRetry={server.retry} />
        )}
      </main>

      <footer className="site-footer">
        <span className="brand-small">
          Trade<em>Helper</em>
        </span>
        <span className="muted">
          Données Massive, Yahoo Finance et BCE, à titre informatif. Cours différés, aucun conseil
          en investissement.
        </span>
      </footer>
      <CompareTray />
    </>
  )
}

export default App

function NotFound() {
  useDocumentTitle('Page introuvable')
  return (
    <div className="empty-state">
      <h1 className="empty-title">Page introuvable</h1>
      <p className="muted">Cette adresse ne mène nulle part. Cherchez une action ou revenez au marché.</p>
      <p className="empty-actions">
        <Link className="button" to="/">
          Retour au marché
        </Link>
      </p>
    </div>
  )
}
