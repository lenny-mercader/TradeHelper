import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, type EtfSort } from '../api'
import { CompareToggle, FollowToggle, QuickActionsLegend } from '../components/QuickActions'
import { Status } from '../components/Status'
import { Term } from '../components/Term'
import { EUROPE_EXCHANGES, US_EXCHANGES, exchangeLabel } from '../etfExchanges'
import {
  formatCompactEur,
  formatDate,
  formatEur,
  formatLocal,
  formatPercent,
  formatRatio,
  formatVolume,
  mostCommonDate,
  trendClass,
} from '../format'
import { useApi } from '../hooks/useApi'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useProMode } from '../hooks/useProMode'
import { useT } from '../i18n/context'

/** Default direction when a column is first chosen: names A to Z, lowest fees first. */
const FIRST_ORDER: Record<EtfSort, 'asc' | 'desc'> = {
  turnover: 'desc',
  name: 'asc',
  change: 'desc',
  fee: 'asc',
  year: 'desc',
  yield: 'desc',
}
const SEARCH_DEBOUNCE_MS = 300

type Filters = {
  q: string
  exchanges: string[]
  hideLeveraged: boolean
  /** As typed, in %: advanced mode only. */
  maxFee: string
  minYield: string
  sort: EtfSort
  order: 'asc' | 'desc'
}
const NO_FILTER = { q: '', exchanges: [], hideLeveraged: false, maxFee: '', minYield: '' }

function useFilters() {
  const [params, setParams] = useSearchParams()
  const sort = (params.get('sort') as EtfSort) || 'turnover'
  const order = params.get('order')
  const filters: Filters = {
    q: params.get('q') ?? '',
    exchanges: params.getAll('exchange'),
    hideLeveraged: params.get('leveraged') === 'hide',
    maxFee: params.get('max_fee') ?? '',
    minYield: params.get('min_yield') ?? '',
    sort,
    order: order === 'asc' || order === 'desc' ? order : (FIRST_ORDER[sort] ?? 'desc'),
  }
  const page = Math.max(1, Number(params.get('page')) || 1)

  /** Any filter or sort change goes back to page 1, except an explicit page change. */
  function update(patch: Partial<Filters> & { page?: number }) {
    const f = { ...filters, ...patch }
    const next = new URLSearchParams()
    if (f.q) next.set('q', f.q)
    for (const e of f.exchanges) next.append('exchange', e)
    if (f.hideLeveraged) next.set('leveraged', 'hide')
    if (f.maxFee) next.set('max_fee', f.maxFee)
    if (f.minYield) next.set('min_yield', f.minYield)
    next.set('sort', f.sort)
    next.set('order', f.order)
    next.set('page', String(patch.page ?? 1))
    setParams(next)
  }

  return { filters, page, update }
}

/** ETFs of the European and US exchanges, one row per listing, at their last close. */
export function EtfCatalogPage() {
  const t = useT()
  useDocumentTitle(t.etfCatalog.title)
  const navigate = useNavigate()
  const pro = useProMode()
  const { filters, page, update } = useFilters()
  const { q, exchanges, hideLeveraged, sort, order } = filters
  // Outside advanced mode its filters are hidden, so they don't apply.
  const maxFee = pro ? filters.maxFee : ''
  const minYield = pro ? filters.minYield : ''

  const [searchInput, setSearchInput] = useState(q)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== q) update({ q: searchInput })
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput])

  const counts = useApi('etf-exchanges', api.etfExchanges)
  const count = useMemo(() => new Map((counts.data ?? []).map((c) => [c.exchange, c.count])), [counts.data])
  const groups = [
    { id: 'europe', label: t.continents.europe, codes: EUROPE_EXCHANGES.filter((c) => count.has(c)) },
    { id: 'us', label: t.etfCatalog.unitedStates, codes: US_EXCHANGES.filter((c) => count.has(c)) },
  ].filter((g) => g.codes.length > 0)

  const result = useApi(
    `etf-catalog:${q}:${exchanges.join(',')}:${hideLeveraged}:${maxFee}:${minYield}:${sort}:${order}:${page}`,
    () => api.etfCatalog({ q, exchanges, hideLeveraged, maxFee, minYield, sort, order, page }),
  )
  const pageCount = result.data ? Math.ceil(result.data.total / result.data.page_size) : 0
  const mainDate = useMemo(() => mostCommonDate((result.data?.rows ?? []).map((r) => r.date)), [result.data])

  // Phones and tablets: the exchanges fold away so the results show in the first screen.
  const isMobile = useMediaQuery('(max-width: 1100px)')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const activeCount = exchanges.length + (hideLeveraged ? 1 : 0) + (maxFee ? 1 : 0) + (minYield ? 1 : 0)
  const hasFilters = q !== '' || activeCount > 0

  function toggle(codes: string[]) {
    const all = codes.every((c) => exchanges.includes(c))
    update({
      exchanges: all ? exchanges.filter((c) => !codes.includes(c)) : [...new Set([...exchanges, ...codes])],
    })
  }

  function clear() {
    setSearchInput('')
    update(NO_FILTER)
  }

  function sortHeader(column: EtfSort, label: string, className?: string) {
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
        <span className="eyebrow">{t.etfCatalog.eyebrow}</span>
        <h1>{t.etfCatalog.title}</h1>
        <p className="muted">{t.etfCatalog.intro}</p>
      </header>

      <div className="catalog-layout etf-catalog">
        <aside className="catalog-filters panel" aria-labelledby="filtres">
          <h2 className="sr-only" id="filtres">
            {t.catalog.filters}
          </h2>
          <div className="search">
            <input
              type="search"
              aria-label={t.catalog.filterLabel}
              placeholder={t.catalog.filterPlaceholder}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          {isMobile && (
            <button
              type="button"
              className="secondary filters-toggle"
              aria-expanded={filtersOpen}
              aria-controls="filtres-detail"
              onClick={() => setFiltersOpen((open) => !open)}
            >
              {filtersOpen ? t.etfCatalog.hideMoreFilters : t.etfCatalog.showMoreFilters}
              {activeCount > 0 && t.catalog.activeFilters(activeCount)}
            </button>
          )}

          <div id="filtres-detail" hidden={isMobile && !filtersOpen}>
            <h3>{t.etfCatalog.exchange}</h3>
            {groups.map((g) => (
              <ul key={g.id} className="etf-exchanges">
                <li className="etf-exchange-group">
                  <label>
                    <input
                      type="checkbox"
                      checked={g.codes.every((c) => exchanges.includes(c))}
                      onChange={() => toggle(g.codes)}
                    />
                    {g.label}
                  </label>
                </li>
                {g.codes.map((c) => (
                  <li key={c}>
                    <label>
                      <input type="checkbox" checked={exchanges.includes(c)} onChange={() => toggle([c])} />
                      <span>{exchangeLabel(c)}</span>
                      <span className="muted small etf-exchange-count">{formatVolume(count.get(c))}</span>
                    </label>
                  </li>
                ))}
              </ul>
            ))}

            <h3>
              <Term id="leverage">{t.etfCatalog.leverage}</Term>
            </h3>
            <ul className="etf-exchanges">
              <li>
                <label>
                  <input
                    type="checkbox"
                    checked={hideLeveraged}
                    onChange={(e) => update({ hideLeveraged: e.target.checked })}
                  />
                  {t.etfCatalog.hideLeveraged}
                </label>
              </li>
            </ul>

            {pro && (
              <div className="screener">
                <h3>{t.catalog.screener}</h3>
                {(
                  [
                    ['maxFee', t.etfCatalog.maxFee, t.etfCatalog.maxFeeHint],
                    ['minYield', t.etfCatalog.minYield, t.etfCatalog.minYieldHint],
                  ] as const
                ).map(([key, label, hint]) => (
                  <div key={key} className="screener-row">
                    <span>{label}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      aria-label={label}
                      placeholder={hint}
                      value={filters[key]}
                      onChange={(e) => update({ [key]: e.target.value })}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        <div className="catalog-main">
          <div className="toolbar">
            {result.data && (
              <span className="muted">
                {t.etfCatalog.total(result.data.total)}
                {mainDate && <> · {t.session.lastCloseOf(formatDate(mainDate))}</>}
              </span>
            )}
            {hasFilters && (
              <button type="button" className="link reset-filters" onClick={clear}>
                {t.catalog.clearFilters}
              </button>
            )}
            <span className="muted small sort-hint">
              {t.catalog.sortHint} · <QuickActionsLegend />
            </span>
          </div>

          <Status loading={result.loading} error={result.error} />

          {result.data && result.data.rows.length === 0 && (
            <div className="empty-state">
              <p className="empty-title">{t.etfCatalog.noneTitle}</p>
              <p className="muted">{t.etfCatalog.noneText}</p>
              {hasFilters && (
                <p className="empty-actions">
                  <button type="button" className="secondary" onClick={clear}>
                    {t.catalog.clearFilters}
                  </button>
                </p>
              )}
            </div>
          )}

          {result.data && result.data.rows.length > 0 && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    {sortHeader('name', t.etfCatalog.colFund, 'left')}
                    <th className="left hide-mobile">{t.etfCatalog.exchange}</th>
                    <th className="hide-narrow">{t.catalog.colPrice}</th>
                    {sortHeader('change', t.catalog.colChange)}
                    {sortHeader('fee', t.etfCatalog.colFee, 'hide-mobile')}
                    {pro && sortHeader('year', t.etfCatalog.colYear, 'hide-mobile')}
                    {pro && sortHeader('yield', t.etfCatalog.colYield, 'hide-mobile hide-tablet')}
                    {sortHeader('turnover', t.etfCatalog.colTurnover, 'hide-mobile')}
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
                      // The whole row opens the fund; the symbol stays a real link for keyboards.
                      onClick={(e) => {
                        if (!(e.target as HTMLElement).closest('a, button')) navigate(`/stock/${encodeURIComponent(r.symbol)}`)
                      }}
                    >
                      <td className="instrument-cell">
                        <Link to={`/stock/${encodeURIComponent(r.symbol)}`} title={r.name ?? undefined}>
                          <span className="symbol">
                            {r.symbol}
                            {r.leveraged && <span className="pegged-tag">{t.etfCatalog.leveragedTag}</span>}
                          </span>
                          <span className="name muted">{r.name ?? ''}</span>
                          {/* Phones have no room for the exchange column or the tag: under the name. */}
                          <span className="etf-exchange-inline muted small">
                            {exchangeLabel(r.exchange)}
                            {r.leveraged && ` · ${t.etfCatalog.leveragedTag}`}
                          </span>
                        </Link>
                      </td>
                      <td className="left hide-mobile place-cell">
                        <span>{exchangeLabel(r.exchange)}</span>
                        <span className="muted">{r.currency ?? ''}</span>
                      </td>
                      <td className="hide-narrow" title={formatLocal(r.close_local, r.currency)}>
                        {formatEur(r.close)}
                        {r.date !== mainDate && (
                          <span className="row-date muted">{t.session.closeOf(formatDate(r.date))}</span>
                        )}
                      </td>
                      <td className={trendClass(r.change_percent)}>{formatPercent(r.change_percent)}</td>
                      <td className="hide-mobile">{formatRatio(r.expense_ratio)}</td>
                      {pro && (
                        <td className={`hide-mobile ${trendClass(r.change_1y)}`}>{formatPercent(r.change_1y)}</td>
                      )}
                      {pro && <td className="muted hide-mobile hide-tablet">{formatRatio(r.dividend_yield)}</td>}
                      <td className="muted hide-mobile">{formatCompactEur(r.turnover)}</td>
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
      </div>
    </>
  )
}
