import { SignInButton, useAuth } from '@clerk/react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, type LiveQuote, type Quote } from '../api'
import { CRYPTO_MARKET, countryLabel } from '../countryGroups'
import { AlertPanel } from '../components/AlertPanel'
import { OrderForm } from '../components/OrderForm'
import { PriceChart } from '../components/PriceChart'
import { ProfileTabs } from '../components/ProfileTabs'
import { CompareToggle, FollowToggle } from '../components/QuickActions'
import { SimilarStocks } from '../components/SimilarStocks'
import { PositionSizer } from '../components/PositionSizer'
import { RealOrderPanel } from '../components/RealOrderPanel'
import { MarketBadge } from '../components/SessionInfo'
import { Status } from '../components/Status'
import { Term } from '../components/Term'
import {
  formatDate,
  formatEur,
  formatLocal,
  formatPercent,
  formatRelativeDate,
  formatTime,
  formatVolume,
  trendClass,
} from '../format'
import { useApi } from '../hooks/useApi'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { usePolling } from '../hooks/usePolling'
import { COMPARE_MAX, compareUrl, useCompareList } from '../hooks/useCompareList'
import { markFollowed } from '../hooks/useFollowed'
import { catalogUrl } from '../links'
import { sectorLabel } from '../sectors'
import { useT } from '../i18n/context'
import { marketOfCurrency, marketStatus } from '../marketHours'

export function StockPage() {
  const t = useT()
  const symbol = (useParams().symbol ?? '').toUpperCase()
  const compare = useCompareList()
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
  // Open or closed from the exchange's usual hours; no recent trade during them means a holiday.
  const market = q?.type === 'CRYPTOCURRENCY' ? CRYPTO_MARKET : marketOfCurrency(q?.currency)
  const hoursStatus = marketStatus(market)
  const status = hoursStatus === 'open' && live.data !== undefined && !lq?.recent ? 'closed' : hoursStatus
  if (quote.error && /unknown symbol|not found|introuvable/i.test(quote.error)) {
    return (
      <div className="empty-state">
        <h1 className="empty-title">{t.stock.notFoundTitle}</h1>
        <p className="muted">{t.stock.notFoundText(symbol)}</p>
        <p className="empty-actions">
          <Link className="button" to="/catalog">
            {t.stock.openCatalog}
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
        loadingText={t.stock.loading(symbol)}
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
              {profile.data && profile.data.other_listings.length > 0 && (
                <p className="muted small stock-listings" title={t.stock.alsoListedHint}>
                  {t.stock.alsoListed}{' '}
                  {profile.data.other_listings.map((l, i) => (
                    <span key={l.symbol}>
                      {i > 0 && ', '}
                      <Link to={`/stock/${encodeURIComponent(l.symbol)}`}>{l.symbol}</Link>
                      {' '}({[l.country && countryLabel(l.country), l.currency].filter(Boolean).join(', ')})
                    </span>
                  ))}
                </p>
              )}
              <p className="stock-price">
                <span>{formatEur(q.close)}</span>
                <span className={trendClass(q.change_percent)}>{formatPercent(q.change_percent)}</span>
                <span className="muted small stock-price-when">
                  <MarketBadge status={status} />
                  {status && <span aria-hidden="true"> · </span>}
                  {lq?.recent ? (
                    <>
                      {t.session.live(formatDate(lq.session_date))} · {t.session.delayed(formatTime(lq.as_of))}
                    </>
                  ) : (
                    t.session.closeOf(formatDate(lq ? lq.session_date : q.date))
                  )}
                </span>
              </p>
            </div>
            <div className="actions">
              <FollowToggle symbol={q.symbol} variant="full" />
              <CompareToggle symbol={q.symbol} variant="full" />
              <Link
                className="button secondary"
                // The current selection, with this stock first: charts side by side or overlaid.
                to={compareUrl(
                  compare.symbols.includes(q.symbol)
                    ? compare.symbols
                    : [q.symbol, ...compare.symbols].slice(0, COMPARE_MAX),
                  'charts',
                )}
                title={t.stock.advancedChartHint}
              >
                {t.stock.advancedChart}
              </Link>
            </div>
          </div>


          {/* Wide screens: the chart and the reading on the left, the ways to act (orders, sizing,
              alert) in a column on the right. Narrow ones: one column, in this order. */}
          <div className="split-layout">
          <div className="split-main">
          <Status loading={history.loading} error={history.error} />
          {history.data && (
            <PriceChart symbol={q.symbol} currency={q.currency} history={history.data} live={lq} />
          )}

          {/* Chart first (above the fold), then the session figures. */}
          <div className="stats">
            {/* Repeats the price above for a stock quoted in euros (D6). */}
            {q.currency !== 'EUR' && (
              <div>
                <span className="muted">{t.stock.priceIn(q.currency ?? t.stock.localCurrency)}</span>
                <strong>{formatLocal(q.close_local, q.currency)}</strong>
              </div>
            )}
            <div>
              <span className="muted"><Term id="volume">{t.stock.volume}</Term></span>
              <strong>{formatVolume(q.volume)}</strong>
            </div>
            <div>
              <span className="muted"><Term id="session">{t.stock.session}</Term></span>
              <strong>{formatDate(q.date)}</strong>
            </div>
          </div>
          {lq && (
            <p className="muted small live-note">
              {t.stock.liveNote}
            </p>
          )}
          </div>

          <aside className="split-side" aria-label={t.stock.actionsLabel}>
            <TradePanel quote={q} />
            <RealOrderPanel quote={q} />
            <PositionSizer quote={q} />
            <AlertPanel quote={q} />
          </aside>

          <div className="split-more">
            <ProfileTabs profile={profile} currency={q.currency} />

            <StockNews symbol={q.symbol} />

            <SimilarStocks
              symbol={q.symbol}
              sector={profile.data?.sector ?? null}
              country={profile.data?.country ?? null}
            />
          </div>
          </div>
        </>
      )}
    </>
  )
}

/** The latest headlines about this stock (Yahoo Finance, in English). Hidden when there are none. */
function StockNews({ symbol }: { symbol: string }) {
  const t = useT()
  const news = useApi(`stock-news-${symbol}`, () => api.stockNews(symbol))
  if (!news.data?.length) return null
  return (
    <section className="panel stock-news">
      <h2>{t.stock.newsTitle}</h2>
      <ul>
        {news.data.map((a) => (
          <li key={a.url}>
            <a href={a.url} target="_blank" rel="noopener noreferrer">
              {a.title}
            </a>
            {a.published_at && <span className="muted small"> · {formatRelativeDate(a.published_at)}</span>}
          </li>
        ))}
      </ul>
      <p className="muted small">{t.stock.newsSource}</p>
    </section>
  )
}

/** Paper trading on this stock (signed-in users), with the shares already held. */
function TradePanel({ quote }: { quote: Quote }) {
  const t = useT()
  const { isSignedIn, userId } = useAuth()
  const [open, setOpen] = useState(false)
  // Loaded once when opened: after an order, the form keeps its confirmation on screen.
  const portfolio = useApi(open && isSignedIn ? `${userId}` : null, () => api.portfolio())
  const held = portfolio.data?.positions.find((p) => p.symbol === quote.symbol)?.quantity ?? 0

  return (
    <section className="panel order-panel">
      <div className="page-head">
        <h2>
          {t.stock.trade(quote.symbol)} <span className="muted small-caps">{t.stock.paperMoney}</span>
        </h2>
        {isSignedIn && (
          <button type="button" className="secondary" onClick={() => setOpen((o) => !o)}>
            {open ? t.stock.close : t.stock.buySell}
          </button>
        )}
      </div>
      {!isSignedIn && (
        <div className="signin-prompt">
          <p className="muted">{t.stock.signInToTrade}</p>
          <SignInButton mode="modal">
            <button type="button" className="secondary">
              {t.site.signIn}
            </button>
          </SignInButton>
        </div>
      )}
      {open && isSignedIn && (
        <>
          <Status loading={portfolio.loading} error={portfolio.error} loadingText={t.stock.loadingPortfolio} />
          {portfolio.data && (
            <>
              <p className="muted order-help">
                {t.stock.available(formatEur(portfolio.data.available))} ·{' '}
                <Link to="/simulator">{t.stock.seePortfolio}</Link>
              </p>
              <OrderForm quote={quote} held={held} />
            </>
          )}
          <p className="muted small">{t.trading.disclaimer}</p>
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
    // The stored volume belongs to the stored session: not shown under a later one.
    volume: live.volume ?? (live.session_date === quote.date ? quote.volume : null),
  }
}
