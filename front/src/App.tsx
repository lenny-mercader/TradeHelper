import { useProMode } from './hooks/useProMode'
import { useRef } from 'react'
import { Show, SignInButton, SignUpButton, UserButton } from '@clerk/react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { CompareTray } from './components/CompareTray'
import { ErrorBoundary } from './components/ErrorBoundary'
import { CurrencySelect } from './components/CurrencySelect'
import { LanguagePicker, LanguageSelect } from './components/LanguagePicker'
import { MacroBar } from './components/MacroBar'
import { ModeSwitch } from './components/ModeSwitch'
import { SearchBox } from './components/SearchBox'
import { ServerWakeNotice } from './components/ServerWakeNotice'
import { SiteNav } from './components/SiteNav'
import { useCompareList } from './hooks/useCompareList'
import { useDocumentTitle } from './hooks/useDocumentTitle'
import { useRouteFocus } from './hooks/useRouteFocus'
import { useServerWake } from './hooks/useServerWake'
import { useT } from './i18n/context'
import { CatalogPage } from './pages/CatalogPage'
import { CryptoCatalogPage } from './pages/CryptoCatalogPage'
import { EtfCatalogPage } from './pages/EtfCatalogPage'
import { GlossaryPage } from './pages/GlossaryPage'
import { ComparePage } from './pages/ComparePage'
import { MarketPage } from './pages/MarketPage'
import { NewsPage } from './pages/NewsPage'
import { CalendarPage } from './pages/CalendarPage'
import { PortfolioPage } from './pages/PortfolioPage'
import { RealPortfolioPage } from './pages/RealPortfolioPage'
import { ProfilePage } from './pages/ProfilePage'
import { StockPage } from './pages/StockPage'
import { WatchlistPage } from './pages/WatchlistPage'

function App() {
  const navigate = useNavigate()
  const { pathname, key: visit } = useLocation()
  // The catalogue's own bar (stocks / ETFs / crypto) stays open on every catalogue page.
  const inCatalog = pathname === '/catalog' || pathname.startsWith('/catalog/')
  const t = useT()
  const pro = useProMode()
  // Checked once per page load: the free-tier API may be asleep (see useServerWake).
  const server = useServerWake()
  const compare = useCompareList()
  const mainRef = useRef<HTMLElement>(null)
  useRouteFocus(mainRef)

  return (
    <>
      <a className="skip-link" href="#contenu">
        {t.site.skipToContent}
      </a>
      <header className="site-header">
        <div className="topbar">
          <Link to="/" className="brand">
            Trade<em>Helper</em>
          </Link>
          <ModeSwitch />
          <SiteNav key={pathname} pro={pro} count={compare.symbols.length} />
          <SearchBox shortcut onSelect={(r) => navigate(`/stock/${encodeURIComponent(r.symbol)}`)} />
          <Link
            to="/profile?tab=display"
            className="display-link"
            aria-label={t.profilePage.tabs.display}
            title={t.profilePage.tabs.display}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor" />
            </svg>
          </Link>
          <div className="account">
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button type="button" className="secondary">
                  {t.site.signIn}
                </button>
              </SignInButton>
              <SignUpButton mode="modal">
                <button type="button">{t.site.signUp}</button>
              </SignUpButton>
            </Show>
            <Show when="signed-in">
              <UserButton>
                <UserButton.MenuItems>
                  <UserButton.Link
                    label={t.profilePage.menu}
                    labelIcon={<span aria-hidden="true">★</span>}
                    href="/profile"
                  />
                </UserButton.MenuItems>
              </UserButton>
            </Show>
          </div>
        </div>
        {inCatalog && (
          <nav className="subbar" aria-label={t.catalog.sections}>
            <NavLink to="/catalog" end>
              {t.catalog.tabStocks}
            </NavLink>
            <NavLink to="/catalog/etf">{t.catalog.tabEtf}</NavLink>
            <NavLink to="/catalog/crypto">{t.catalog.tabCrypto}</NavLink>
          </nav>
        )}
        <MacroBar />
      </header>

      <main id="contenu" ref={mainRef} tabIndex={-1}>
        {server.state === 'ready' ? (
          <ErrorBoundary resetKey={visit}>
            <Routes>
              <Route path="/" element={<MarketPage />} />
              <Route path="/watchlist" element={<WatchlistPage />} />
              <Route path="/portfolio" element={<RealPortfolioPage />} />
              <Route path="/simulator" element={<PortfolioPage />} />
              <Route path="/stock/:symbol" element={<StockPage />} />
              <Route path="/compare" element={<ComparePage />} />
              <Route path="/catalog" element={<CatalogPage />} />
              <Route path="/catalog/etf" element={<EtfCatalogPage />} />
              <Route path="/catalog/crypto" element={<CryptoCatalogPage />} />
              <Route path="/news" element={<NewsPage />} />
              <Route path="/glossary" element={<GlossaryPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route
                path="*"
                element={<NotFound />}
              />
            </Routes>
          </ErrorBoundary>
        ) : (
          <ServerWakeNotice state={server.state} onRetry={server.retry} />
        )}
      </main>

      <footer className="site-footer">
        <span className="brand-small">
          Trade<em>Helper</em>
        </span>
        <span className="muted">
          {t.site.footer} {t.site.chartsBy}{' '}
          <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">
            TradingView Lightweight Charts™
          </a>
        </span>
        <span className="site-choices">
          <CurrencySelect />
          <LanguageSelect />
        </span>
      </footer>
      <CompareTray />
      <LanguagePicker />
    </>
  )
}

export default App

function NotFound() {
  const t = useT()
  useDocumentTitle(t.notFound.title)
  return (
    <div className="empty-state">
      <h1 className="empty-title">{t.notFound.title}</h1>
      <p className="muted">{t.notFound.text}</p>
      <p className="empty-actions">
        <Link className="button" to="/">
          {t.notFound.back}
        </Link>
      </p>
    </div>
  )
}
