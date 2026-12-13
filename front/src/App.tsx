import { Show, SignInButton, SignUpButton, UserButton } from '@clerk/react'
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router'
import { SearchBox } from './components/SearchBox'
import { ServerWakeNotice } from './components/ServerWakeNotice'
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

  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">
          Trade<em>Helper</em>
        </Link>
        <nav>
          <NavLink to="/" end>
            Marché
          </NavLink>
          <NavLink to="/watchlist">Suivies</NavLink>
          <NavLink to="/portfolio">Portefeuille</NavLink>
          <NavLink to="/compare">Comparer</NavLink>
          <NavLink to="/catalog">Catalogue</NavLink>
          <NavLink to="/news">Actualité</NavLink>
        </nav>
        <SearchBox onSelect={(r) => navigate(`/stock/${encodeURIComponent(r.symbol)}`)} />
        <div className="account">
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button type="button" className="secondary">
                Se connecter
              </button>
            </SignInButton>
            <SignUpButton mode="modal">
              <button type="button">S'inscrire</button>
            </SignUpButton>
          </Show>
          <Show when="signed-in">
            <UserButton />
          </Show>
        </div>
      </header>

      <main>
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
              element={
                <p>
                  Page introuvable. <Link to="/">Retour au marché</Link>
                </p>
              }
            />
          </Routes>
        ) : (
          <ServerWakeNotice state={server.state} onRetry={server.retry} />
        )}
      </main>
    </>
  )
}

export default App
