import { SignInButton, useAuth } from '@clerk/react'
import { type ReactNode, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, type InstrumentProfile, type LiveQuote, type Quote } from '../api'
import { CRYPTO_MARKET, countryLabel } from '../countryGroups'
import { AlertPanel } from '../components/AlertPanel'
import { OrderForm } from '../components/OrderForm'
import { PriceChart } from '../components/PriceChart'
import { ProfileSections, ProfileTabs } from '../components/ProfileTabs'
import { FundPanel } from '../components/FundPanel'
import { fundFigures } from '../fundFigures'
import { CompareToggle, FollowToggle } from '../components/QuickActions'
import { SimilarStocks } from '../components/SimilarStocks'
import { PositionSizer } from '../components/PositionSizer'
import { RealOrderPanel } from '../components/RealOrderPanel'
import { MarketBadge } from '../components/SessionInfo'
import { Status } from '../components/Status'
import { Term } from '../components/Term'
import {
  formatCompactLocal,
  formatDate,
  formatEur,
  formatHeadline,
  formatLocal,
  formatPercent,
  formatRelativeDate,
  formatTime,
  formatRatio,
  formatVolume,
  trendClass,
} from '../format'
import { usePortfolios } from '../hooks/usePortfolios'
import { useProMode } from '../hooks/useProMode'
import { storedTheme } from '../hooks/useSettings'
import { useApi } from '../hooks/useApi'
import { displayCurrency } from '../hooks/useCurrency'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { usePolling } from '../hooks/usePolling'
import { compareUrl } from '../hooks/useCompareList'
import { markFollowed } from '../hooks/useFollowed'
import { catalogUrl } from '../links'
import { sectorLabel } from '../sectors'
import { useT } from '../i18n/context'
import { marketOfCurrency, marketStatus } from '../marketHours'

export function StockPage() {
  const t = useT()
  const symbol = (useParams().symbol ?? '').toUpperCase()
  const pro = useProMode()
  const [theme] = useState(storedTheme)
  const [print, setPrint] = useState<HTMLDivElement | null>(null)
  const { isLoaded, userId } = useAuth()
  // Keyed by user too: `followed` depends on who is signed in. Wait for Clerk to avoid a double load.
  const quote = useApi(isLoaded ? `${symbol}:${userId ?? 'anonymous'}` : null, () =>
    api.instrument(symbol),
  )
  // Wait for the quote: it triggers the first load of the history on the server.
  useDocumentTitle(quote.data ? `${quote.data.name ?? symbol} (${symbol})` : symbol)
  const history = useApi(quote.data ? symbol : null, () => api.history(symbol))
  // The latest price (or close, see PriceMode), refetched every minute while the tab is visible (the server caches ~3 min).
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
  const status = hoursStatus === 'open' && live.data !== undefined && !lq?.market_open ? 'closed' : hoursStatus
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
          {/* Hero: who it is, where the price stands (today and over a year), what can be done. */}
          <section className="stock-hero">
            <div className="stock-hero-id">
              <span className="eyebrow">
                {q.symbol}
                {q.exchange ? ` · ${q.exchange}` : ''}
                {q.currency ? ` · ${q.currency}` : ''}
              </span>
              {/* The name and the price on one line: the price is read first, beside the name. */}
              <div className="stock-hero-headline">
                <h1>{q.name ?? q.symbol}</h1>
                <div className="stock-hero-quote">
                  {theme === 'estampe' && <div ref={setPrint} className="stock-print" aria-hidden="true" />}
                  <p className="stock-price">
                    <span className="stock-price-value">{formatHeadline(q.close)}</span>
                    <span className={`stock-change ${trendClass(q.change_percent)}`}>{formatPercent(q.change_percent)}</span>
                  </p>
                  <p className="muted small stock-price-when">
                    <MarketBadge status={status} />
                    {status && <span aria-hidden="true"> · </span>}
                    {lq?.recent ? (
                      <>
                        {t.session.live(formatDate(lq.session_date))} · {t.session.delayed(formatTime(lq.as_of))}
                      </>
                    ) : (
                      t.session.closeOf(formatDate(lq ? lq.session_date : q.date))
                    )}
                  </p>
                  {lq?.recent && <p className="muted small live-note">{t.stock.liveNote}</p>}
                </div>
              </div>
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
            </div>

            <div className="actions stock-hero-actions">
              <FollowToggle symbol={q.symbol} variant="full" />
              <CompareToggle symbol={q.symbol} variant="full" />
            </div>

            {profile.data?.week52_low != null && profile.data.week52_high != null && q.close_local != null && (
              <RangeBar
                low={profile.data.week52_low}
                high={profile.data.week52_high}
                value={q.close_local}
                currency={q.currency}
              />
            )}
          </section>


          {/* Wide screens: the chart and the reading on the left, the ways to act (orders, sizing,
              alert) in a column on the right. Narrow ones: one column, in this order. */}
          <div className="split-layout">
            <div className="split-main">
              <Status loading={history.loading} error={history.error} />
              {history.data && (
                <PriceChart
                  theme={theme}
                  printTarget={print}
                  symbol={q.symbol}
                  currency={q.currency}
                  history={history.data}
                  live={lq}
                  // This stock alone, full screen, with every tool of the comparator's charts.
                  advancedTo={`${compareUrl([q.symbol], 'charts')}&full=1`}
                />
              )}
              {/* The chart first: it is what the page is opened for; the figures follow it. */}
              {profile.data?.fund?.leveraged && <p className="fund-warning">{t.etf.leveragedWarning}</p>}
              <KeyFigures q={q} profile={profile.data} pro={pro} />
            </div>

            <aside className="split-side stock-ticket" aria-labelledby="stock-ticket-title">
              <div className="stock-ticket-head">
                <h2 id="stock-ticket-title" className="eyebrow stock-ticket-title">{q.type === 'ETF' ? t.etf.actionsLabel : t.stock.actionsLabel}</h2>
                {/* The price stays in sight while the page scrolls: the ticket is sticky. */}
                <p className="stock-ticket-quote">
                  <span>{formatEur(q.close)}</span>
                  <span className={trendClass(q.change_percent)}>{formatPercent(q.change_percent)}</span>
                </p>
              </div>
              <TradePanel quote={q} />
              <RealOrderPanel quote={q} />
              <PositionSizer quote={q} />
              <AlertPanel quote={q} />
            </aside>

            <div className="split-more">
              {/* A fund: what it holds. A company, advanced: every figure at once; simple: one tab at a time. */}
              {q.type === 'ETF' ? (
                <FundPanel profile={profile} pro={pro} />
              ) : pro ? (
                <ProfileSections profile={profile} currency={q.currency} />
              ) : (
                <ProfileTabs profile={profile} currency={q.currency} />
              )}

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
              <span className="stock-news-title">{a.title}</span>
              {a.published_at && <span className="muted small stock-news-when">{formatRelativeDate(a.published_at)}</span>}
              <span className="stock-news-arrow" aria-hidden="true">↗</span>
            </a>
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
  const portfolios = usePortfolios(open && isSignedIn ? userId : null)
  const { id } = portfolios
  const portfolio = useApi(open && isSignedIn ? `${userId}:${id}` : null, () => api.portfolio(undefined, id), {
    keepPrevious: true,
  })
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
          <p className="muted">{quote.type === 'ETF' ? t.etf.signInToTrade : t.stock.signInToTrade}</p>
          <SignInButton mode="modal">
            <button type="button" className="secondary">
              {t.site.signIn}
            </button>
          </SignInButton>
        </div>
      )}
      {open && isSignedIn && (
        <>
          <Status loading={portfolio.loading && !portfolio.data} error={portfolio.error} loadingText={t.stock.loadingPortfolio} />
          {portfolios.all.length > 1 && (
            <label className="order-portfolio muted">
              {t.portfolio.which}
              <select value={portfolios.current?.id} onChange={(e) => portfolios.choose(Number(e.target.value))}>
                {portfolios.all.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name ?? t.portfolio.mainName}
                  </option>
                ))}
              </select>
            </label>
          )}
          {portfolio.data && (
            <>
              <p className="muted order-help">
                {t.stock.available(formatEur(portfolio.data.available))} ·{' '}
                <Link to="/simulator">{t.stock.seePortfolio}</Link>
              </p>
              <OrderForm key={id} quote={quote} held={held} portfolio={id} />
            </>
          )}
          <p className="muted small">{t.trading.disclaimer}</p>
        </>
      )}
    </section>
  )
}

/** The quote brought to the latest price fetched since. */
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

/** Where today's price sits between the lowest and the highest of the last 52 weeks. */
function RangeBar({ low, high, value, currency }: { low: number; high: number; value: number; currency: string | null }) {
  const t = useT()
  const span = high - low
  const at = span > 0 ? Math.min(1, Math.max(0, (value - low) / span)) : 0.5
  return (
    <div className="range-bar" role="img" aria-label={`${t.profile.low52} ${formatLocal(low, currency)}, ${t.profile.high52} ${formatLocal(high, currency)}`}>
      <div className="range-bar-head">
        <span className="eyebrow">
          <Term id="range52">{t.stock.range52}</Term>
        </span>
        <span className="muted small">{t.stock.range52At(Math.round(at * 100))}</span>
      </div>
      <div className="range-bar-track">
        <span className="range-bar-fill" style={{ width: `${at * 100}%` }} />
        <span className="range-bar-mark" style={{ left: `${at * 100}%` }} />
      </div>
      <div className="range-bar-ends small">
        <span>{formatLocal(low, currency)}</span>
        <span>{formatLocal(high, currency)}</span>
      </div>
    </div>
  )
}

/**
 * The figures under the chart. Simple mode: a few landmarks anyone can read (size, dividend,
 * analysts' view, volume). Advanced mode: the session's trading figures only, as its fundamentals
 * panel follows with the rest.
 */
function KeyFigures({ q, profile, pro }: { q: Quote; profile?: InstrumentProfile; pro: boolean }) {
  const t = useT()
  const cur = q.currency
  const cells: { key: string; label: ReactNode; value: string; note?: string }[] = []
  if (cur !== displayCurrency().currency) {
    cells.push({ key: 'local', label: t.stock.priceIn(cur ?? t.stock.localCurrency), value: formatLocal(q.close_local, cur) })
  }
  if (profile?.fund) {
    for (const { term, label, ...cell } of fundFigures(t, profile)) {
      cells.push({ ...cell, label: term ? <Term id={term}>{label}</Term> : label })
    }
  }
  if (pro) {
    cells.push({ key: 'volume', label: <Term id="volume">{t.stock.volume}</Term>, value: formatVolume(q.volume) })
    if (profile?.average_volume != null) {
      cells.push({ key: 'avgvol', label: <Term id="volume">{t.profile.avgVolume}</Term>, value: formatVolume(profile.average_volume) })
    }
  }
  // Advanced mode lists every fundamental right below the chart: here, only the session figures.
  if (!pro && !profile?.fund && profile?.market_cap != null) {
    cells.push({ key: 'cap', label: <Term id="marketCap">{t.profile.marketCap}</Term>, value: formatCompactLocal(profile.market_cap, cur) })
  }
  if (!pro && !profile?.fund && profile?.dividend_yield != null) {
    cells.push({ key: 'div', label: <Term id="dividendYield">{t.profile.dividendYield}</Term>, value: formatRatio(profile.dividend_yield) })
  }
  if (!pro && profile?.recommendation) {
    cells.push({
      key: 'analysts',
      label: t.profile.recommendationLabel,
      value: t.profile.recommendation[profile.recommendation] ?? profile.recommendation,
      note: profile.target_mean_price != null ? t.stock.targetNote(formatLocal(profile.target_mean_price, cur)) : undefined,
    })
  }
  if (!pro) {
    cells.push({ key: 'volume', label: <Term id="volume">{t.stock.volume}</Term>, value: formatVolume(q.volume) })
  }
  return (
    <div className={`stats stock-figures${pro ? ' dense' : ''}`}>
      {cells.map((c) => (
        <div key={c.key}>
          <span className="muted">{c.label}</span>
          <strong>{c.value}</strong>
          {c.note && <span className="muted small">{c.note}</span>}
        </div>
      ))}
    </div>
  )
}
