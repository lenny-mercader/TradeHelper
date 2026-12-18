import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, type CryptoSort } from '../api'
import { CompareToggle, FollowToggle, QuickActionsLegend } from '../components/QuickActions'
import { Status } from '../components/Status'
import { formatCompactLocal, formatEur, formatLocal, formatPercent, trendClass } from '../format'
import { CRYPTO_MARKET } from '../countryGroups'
import { SessionInfo } from '../components/SessionInfo'
import { useApi } from '../hooks/useApi'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useT } from '../i18n/context'

/** Default direction when a column is first chosen: rank 1 and names A first, figures largest. */
const FIRST_ORDER: Record<CryptoSort, 'asc' | 'desc'> = { rank: 'asc', name: 'asc', change: 'desc', volume: 'desc' }
const SEARCH_DEBOUNCE_MS = 300

/** BTC for BTC-USD (and HYPE for HYPE32196-USD, Yahoo's name for a ticker two coins share). */
const coinSymbol = (symbol: string) => symbol.replace(/\d*-USD$/, '')

function useFilters() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const hidePegged = params.get('stable') === 'hide'
  const sort = (params.get('sort') as CryptoSort) || 'rank'
  const order: 'asc' | 'desc' = params.get('order') === 'desc' ? 'desc' : params.get('order') === 'asc' ? 'asc' : FIRST_ORDER[sort]
  const page = Math.max(1, Number(params.get('page')) || 1)

  function update(patch: { q?: string; hidePegged?: boolean; sort?: CryptoSort; order?: 'asc' | 'desc'; page?: number }) {
    const next = new URLSearchParams()
    const nq = patch.q ?? q
    if (nq) next.set('q', nq)
    if (patch.hidePegged ?? hidePegged) next.set('stable', 'hide')
    next.set('sort', patch.sort ?? sort)
    next.set('order', patch.order ?? order)
    // Any filter or sort change goes back to page 1, except an explicit page change.
    next.set('page', String(patch.page ?? 1))
    setParams(next)
  }

  return { q, hidePegged, sort, order, page, update }
}

/** The largest cryptocurrencies, ranked by market cap, with yesterday's move (UTC day). */
export function CryptoCatalogPage() {
  const t = useT()
  useDocumentTitle(t.cryptoCatalog.title)
  const navigate = useNavigate()
  // "Variation (veille)" does not fit a phone's column: the intro already says it is yesterday's.
  const isPhone = useMediaQuery('(max-width: 600px)')
  const { q, hidePegged, sort, order, page, update } = useFilters()
  const [searchInput, setSearchInput] = useState(q)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== q) update({ q: searchInput })
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput])

  const result = useApi(`crypto-catalog:${q}:${hidePegged}:${sort}:${order}:${page}`, () =>
    api.cryptoCatalog({ q, hidePegged, sort, order, page }),
  )
  const pageCount = result.data ? Math.ceil(result.data.total / result.data.page_size) : 0

  function sortHeader(column: CryptoSort, label: string, className?: string) {
    const current = sort === column
    return (
      <th className={className} aria-sort={current ? (order === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button
          type="button"
          className={`sort-header${current ? ' current' : ''}`}
          onClick={() =>
            update(current ? { order: order === 'desc' ? 'asc' : 'desc' } : { sort: column, order: FIRST_ORDER[column] })
          }
        >
          {label}
          <span aria-hidden="true">{current ? (order === 'asc' ? '↑' : '↓') : '↕'}</span>
        </button>
      </th>
    )
  }

  return (
    <>
      <header className="page-intro">
        <span className="eyebrow">{t.cryptoCatalog.eyebrow}</span>
        <h1>{t.cryptoCatalog.title}</h1>
        <p className="muted">
          {t.cryptoCatalog.intro}
        </p>
        {result.data?.date && (
          <p className="muted small">
            <SessionInfo market={CRYPTO_MARKET} date={result.data.date} />
          </p>
        )}
      </header>

      <div className="crypto-catalog">
        <div className="toolbar crypto-toolbar">
          <div className="search">
            <input
              type="search"
              aria-label={t.catalog.filterLabel}
              placeholder={t.catalog.filterPlaceholder}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <label className="checkbox">
            <input type="checkbox" checked={hidePegged} onChange={(e) => update({ hidePegged: e.target.checked })} />
            {t.cryptoCatalog.hidePegged}
          </label>
          {result.data && <span className="muted">{t.cryptoCatalog.total(result.data.total)}</span>}
          <span className="muted small sort-hint">
            {t.catalog.sortHint} · <QuickActionsLegend />
          </span>
        </div>

        <Status loading={result.loading} error={result.error} />

        {result.data && result.data.rows.length === 0 && (
          <div className="empty-state">
            <p className="empty-title">{t.cryptoCatalog.noneTitle}</p>
            <p className="muted">{t.cryptoCatalog.noneText}</p>
          </div>
        )}

        {result.data && result.data.rows.length > 0 && (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  {sortHeader('rank', '#', 'rank-col hide-mobile')}
                  {sortHeader('name', t.cryptoCatalog.colCoin, 'left')}
                  <th className="hide-narrow">{t.catalog.colPrice}</th>
                  {sortHeader('change', isPhone ? t.catalog.colChange : t.cryptoCatalog.colChange)}
                  <th className="hide-mobile">{t.catalog.colCap}</th>
                  {sortHeader('volume', t.cryptoCatalog.colVolume, 'hide-mobile')}
                  <th className="actions-col">
                    <span className="sr-only">{t.catalog.colActions}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.data.rows.map((r) => (
                  <tr
                    key={r.symbol}
                    className="row-link"
                    // The whole row opens the coin; the symbol stays a real link for keyboards.
                    onClick={(e) => {
                      if (!(e.target as HTMLElement).closest('a, button, input')) {
                        navigate(`/stock/${encodeURIComponent(r.symbol)}`)
                      }
                    }}
                  >
                    <td className="muted rank-col hide-mobile">{r.rank}</td>
                    <td className="instrument-cell">
                      <Link to={`/stock/${encodeURIComponent(r.symbol)}`}>
                        <span className="symbol">{coinSymbol(r.symbol)}</span>
                        <span className="name muted">
                          {r.name ?? ''}
                          {r.pegged && <span className="pegged-tag">{t.cryptoCatalog.pegged}</span>}
                        </span>
                      </Link>
                    </td>
                    <td className="hide-narrow" title={formatLocal(r.close_local, 'USD')}>
                      {formatEur(r.close)}
                    </td>
                    <td className={trendClass(r.change_percent)}>{formatPercent(r.change_percent)}</td>
                    <td className="muted hide-mobile">{formatCompactLocal(r.market_cap, 'EUR')}</td>
                    <td className="muted hide-mobile">{formatCompactLocal(r.volume, 'EUR')}</td>
                    <td className="actions-col">
                      <span className="row-actions">
                        <FollowToggle symbol={r.symbol} />
                        <CompareToggle symbol={r.symbol} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pageCount > 1 && (
          <div className="pagination">
            <button type="button" className="secondary" disabled={page <= 1} onClick={() => update({ page: page - 1 })}>
              {t.catalog.previous}
            </button>
            <span className="muted">{t.catalog.page(page, pageCount)}</span>
            <button
              type="button"
              className="secondary"
              disabled={page >= pageCount}
              onClick={() => update({ page: page + 1 })}
            >
              {t.catalog.next}
            </button>
          </div>
        )}
      </div>
    </>
  )
}
