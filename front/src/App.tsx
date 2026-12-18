import { useProMode } from './hooks/useProMode'
import { useRef } from 'react'
import { Show, SignInButton, SignUpButton, UserButton } from '@clerk/react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { CompareTray } from './components/CompareTray'
import { LanguagePicker, LanguageSelect } from './components/LanguagePicker'
import { MacroBar } from './components/MacroBar'
import { ModeSwitch } from './components/ModeSwitch'
import { SearchBox } from './components/SearchBox'
import { ServerWakeNotice } from './components/ServerWakeNotice'
import { useCompareList } from './hooks/useCompareList'
import { useDocumentTitle } from './hooks/useDocumentTitle'
import { useRouteFocus } from './hooks/useRouteFocus'
import { useServerWake } from './hooks/useServerWake'
import { useT } from './i18n/context'
import { CatalogPage } from './pages/CatalogPage'
import { CryptoCatalogPage } from './pages/CryptoCatalogPage'
import { GlossaryPage } from './pages/GlossaryPage'
import { ComparePage } from './pages/ComparePage'
import { MarketPage } from './pages/MarketPage'
import { NewsPage } from './pages/NewsPage'
import { CalendarPage } from './pages/CalendarPage'
import { PortfolioPage } from './pages/PortfolioPage'
import { ProfilePage } from './pages/ProfilePage'
import { StockPage } from './pages/StockPage'
import { WatchlistPage } from './pages/WatchlistPage'

function App() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // The catalogue's own bar (stocks / crypto) stays open on every catalogue page.
  const inCatalog = pathname === '/catalog' || pathname.startsWith('/catalog/')
  const onStock = pathname.startsWith('/stock/')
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
          <nav aria-label={t.site.sections}>
            <NavLink to="/" end>
              {t.site.nav.market}
            </NavLink>
            {/* A stock page belongs to the catalogue: keep its tab lit there. */}
            <NavLink
              to="/catalog"
              className={({ isActive }) => (isActive || onStock ? 'active' : undefined)}
            >
              {t.site.nav.catalog}
            </NavLink>
            <NavLink to="/compare">
              {t.site.nav.compare}
              {compare.symbols.length > 0 && (
                <span className="nav-count">
                  {compare.symbols.length}
                  <span className="sr-only"> {t.site.selectedCount}</span>
                </span>
              )}
            </NavLink>
            <NavLink to="/news">{t.site.nav.news}</NavLink>
            <NavLink to="/glossary">{t.site.nav.glossary}</NavLink>
            {pro && <NavLink to="/calendar">{t.calendar.nav}</NavLink>}
            <span className="nav-divider" aria-hidden="true" />
            <NavLink to="/watchlist">{t.site.nav.watchlist}</NavLink>
            <NavLink to="/portfolio">{t.site.nav.portfolio}</NavLink>
          </nav>
          <SearchBox shortcut onSelect={(r) => navigate(`/stock/${encodeURIComponent(r.symbol)}`)} />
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
            <NavLink to="/catalog/crypto">{t.catalog.tabCrypto}</NavLink>
          </nav>
        )}
        <MacroBar />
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
        ) : (
          <ServerWakeNotice state={server.state} onRetry={server.retry} />
        )}
      </main>

      <footer className="site-footer">
        <span className="brand-small">
          Trade<em>Helper</em>
        </span>
        <span className="muted">{t.site.footer}</span>
        <LanguageSelect />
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
