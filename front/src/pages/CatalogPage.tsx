import { intlTag } from '../i18n/locale'
import { useProMode } from '../hooks/useProMode'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, type CatalogSort } from '../api'
import { CompareToggle, FollowToggle, QuickActionsLegend } from '../components/QuickActions'
import { Status } from '../components/Status'
import { CONTINENTS, countryLabel } from '../countryGroups'
import { sectorLabel } from '../sectors'
import { formatCompactLocal, formatDate, formatEur, formatPercent, mostCommonDate, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useT } from '../i18n/context'
import { sessionInProgress } from '../marketHours'

/** Default direction when a column is first chosen: names A to Z, figures largest first. */
const FIRST_ORDER: Record<CatalogSort, 'asc' | 'desc'> = {
  name: 'asc',
  change: 'desc',
  market_cap: 'desc',
  from_high: 'desc', // closest to the high first
  rel_volume: 'desc',
}

/** Pro mode's screener bounds, as typed (market cap in billions of EUR), kept in the URL. */
const SCREEN_KEYS = [
  'min_cap',
  'max_cap',
  'min_pe',
  'max_pe',
  'min_change',
  'max_change',
  'max_from_high',
  'min_rel_volume',
] as const
type ScreenKey = (typeof SCREEN_KEYS)[number]
type Screen = Partial<Record<ScreenKey, string>>

function useFilters() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const countries = params.getAll('country')
  const sector = params.get('sector') ?? ''
  const sort = (params.get('sort') as CatalogSort) || 'market_cap'
  const order: 'asc' | 'desc' = params.get('order') === 'asc' ? 'asc' : 'desc'
  const page = Math.max(1, Number(params.get('page')) || 1)
  const screen: Screen = {}
  for (const k of SCREEN_KEYS) {
    const v = params.get(k)
    if (v) screen[k] = v
  }

  function update(patch: {
    q?: string
    countries?: string[]
    sector?: string
    sort?: CatalogSort
    order?: 'asc' | 'desc'
    page?: number
    screen?: Screen
  }) {
    const next = new URLSearchParams()
    const nq = patch.q ?? q
    const ncountries = patch.countries ?? countries
    const nsector = patch.sector ?? sector
    if (nq) next.set('q', nq)
    for (const c of ncountries) next.append('country', c)
    if (nsector) next.set('sector', nsector)
    for (const [k, v] of Object.entries(patch.screen ?? screen)) if (v) next.set(k, v)
    next.set('sort', patch.sort ?? sort)
    next.set('order', patch.order ?? order)
    // Any filter/sort change goes back to page 1, except an explicit page change.
    const samePage = patch.page !== undefined
    next.set('page', String(samePage ? patch.page : 1))
    setParams(next)
  }

  return { q, countries, sector, sort, order, page, screen, update }
}

const SEARCH_DEBOUNCE_MS = 300

export function CatalogPage() {
  const t = useT()
  useDocumentTitle(t.catalog.title)
  const { q, countries, sector, sort, order, page, screen, update } = useFilters()
  const pro = useProMode()
  // Outside pro mode the screener bounds are ignored (and hidden).
  const activeScreen = pro ? screen : {}
  const navigate = useNavigate()
  // Debounced locally: the URL (and the refetch it triggers) only updates after a short pause,
  // not on every keystroke.
  const [searchInput, setSearchInput] = useState(q)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== q) update({ q: searchInput })
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput])

  const facets = useApi('catalog-facets', api.catalogFacets)
  const key = `catalog:${q}:${countries.join(',')}:${sector}:${sort}:${order}:${page}:${JSON.stringify(activeScreen)}`
  const result = useApi(key, () =>
    api.catalog({ q, countries, sector, sort, order, page, screen: activeScreen }),
  )

  // Each continent only lists the countries actually present in the data; continents with none
  // of their countries present are skipped entirely.
  const continents = useMemo(() => {
    const present = new Set(facets.data?.countries ?? [])
    return CONTINENTS.map((c) => ({ ...c, countries: c.countries.filter((n) => present.has(n)) })).filter(
      (c) => c.countries.length > 0,
    )
  }, [facets.data])
  const groupedCountries = useMemo(() => new Set(continents.flatMap((c) => c.countries)), [continents])
  const ungroupedCountries = useMemo(
    () => (facets.data?.countries ?? []).filter((c) => !groupedCountries.has(c)),
    [facets.data, groupedCountries],
  )

  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  // M14: on a phone or a tablet (portrait or landscape), country and sector filters fold away so the results show in the first
  // screen. The name filter stays in view: it is the most used.
  const isMobile = useMediaQuery('(max-width: 1100px)')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const showMoreFilters = !isMobile || filtersOpen
  const moreFilterCount = countries.length + (sector ? 1 : 0)
  function toggleExpanded(name: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(name)) {
        next.delete(name)
      } else {
        next.add(name)
      }
      return next
    })
  }

  function toggleCountry(country: string) {
    update({
      countries: countries.includes(country)
        ? countries.filter((c) => c !== country)
        : [...countries, country],
    })
  }

  function toggleContinent(continentCountries: string[]) {
    const allChecked = continentCountries.every((c) => countries.includes(c))
    update({
      countries: allChecked
        ? countries.filter((c) => !continentCountries.includes(c))
        : [...new Set([...countries, ...continentCountries])],
    })
  }

  function sortBy(column: CatalogSort) {
    if (column === sort) update({ order: order === 'desc' ? 'asc' : 'desc' })
    else update({ sort: column, order: FIRST_ORDER[column] })
  }

  function sortHeader(column: CatalogSort, label: string, className?: string) {
    const current = sort === column
    return (
      <th
        className={className}
        aria-sort={current ? (order === 'asc' ? 'ascending' : 'descending') : 'none'}
      >
        <button type="button" className={`sort-header${current ? ' current' : ''}`} onClick={() => sortBy(column)}>
          {label}
          <span aria-hidden="true">{current ? (order === 'asc' ? '↑' : '↓') : '↕'}</span>
        </button>
      </th>
    )
  }

  const hasFilters =
    q !== '' || countries.length > 0 || sector !== '' || Object.keys(activeScreen).length > 0

  const pageCount = result.data ? Math.ceil(result.data.total / result.data.page_size) : 0
  // The session most rows of the page describe; a row from another one (another market, or not
  // updated yet) says its own date under its price.
  const mainDate = useMemo(() => mostCommonDate((result.data?.rows ?? []).map((r) => r.date)), [result.data])

  return (
    <>
      <header className="page-intro">
        <span className="eyebrow">{t.catalog.eyebrow}</span>
        <h1>{t.catalog.title}</h1>
        <p className="muted">
          {t.catalog.intro}
        </p>
      </header>

      <div className="catalog-layout">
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
              {filtersOpen ? t.catalog.hideMoreFilters : t.catalog.showMoreFilters}
              {moreFilterCount > 0 && t.catalog.activeFilters(moreFilterCount)}
            </button>
          )}

          <div id="filtres-detail" hidden={!showMoreFilters}>
            <h3>{t.catalog.country}</h3>
            <ul className="catalog-country-list">
              {continents.map((cont) => {
                const allChecked = cont.countries.every((c) => countries.includes(c))
                const isExpanded = expanded.has(cont.id)
                return (
                  <li key={cont.id} className="catalog-continent">
                    <div className="catalog-continent-row">
                      <label>
                        <input
                          type="checkbox"
                          checked={allChecked}
                          onChange={() => toggleContinent(cont.countries)}
                        />
                        {t.continents[cont.id]}
                      </label>
                      <button
                        type="button"
                        className="catalog-continent-toggle"
                        aria-label={isExpanded ? t.catalog.collapse(t.continents[cont.id]) : t.catalog.expand(t.continents[cont.id])}
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpanded(cont.id)}
                      >
                        {isExpanded ? '▾' : '▸'}
                      </button>
                    </div>
                    {isExpanded && (
                      <ul className="catalog-continent-countries">
                        {cont.countries.map((c) => (
                          <li key={c}>
                            <label>
                              <input
                                type="checkbox"
                                checked={countries.includes(c)}
                                onChange={() => toggleCountry(c)}
                              />
                              {countryLabel(c)}
                            </label>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
              {ungroupedCountries.map((c) => (
                <li key={c}>
                  <label>
                    <input
                      type="checkbox"
                      checked={countries.includes(c)}
                      onChange={() => toggleCountry(c)}
                    />
                    {countryLabel(c)}
                  </label>
                </li>
              ))}
            </ul>

            <h3>{t.catalog.sector}</h3>
            <select value={sector} onChange={(e) => update({ sector: e.target.value })}>
              <option value="">{t.catalog.allSectors}</option>
              {facets.data?.sectors.map((s) => (
                <option key={s} value={s}>
                  {sectorLabel(s)}
                </option>
              ))}
            </select>

            {pro && (
              <div className="screener">
                <h3>{t.catalog.screener}</h3>
                {(
                  [
                    ['cap', t.catalog.screenCap],
                    ['pe', t.catalog.screenPe],
                    ['change', t.catalog.screenChange],
                  ] as const
                ).map(([name, label]) => (
                  <div key={name} className="screener-row">
                    <span>{label}</span>
                    {(['min', 'max'] as const).map((bound) => {
                      const k = `${bound}_${name}` as ScreenKey
                      return (
                        <input
                          key={k}
                          type="number"
                          inputMode="decimal"
                          step="any"
                          aria-label={`${label} ${bound === 'min' ? t.catalog.screenMin : t.catalog.screenMax}`}
                          placeholder={bound === 'min' ? t.catalog.screenMin : t.catalog.screenMax}
                          value={screen[k] ?? ''}
                          onChange={(e) => update({ screen: { ...screen, [k]: e.target.value } })}
                        />
                      )
                    })}
                  </div>
                ))}
                {(
                  [
                    ['max_from_high', t.catalog.screenFromHigh, t.catalog.screenFromHighHint],
                    ['min_rel_volume', t.catalog.screenRelVolume, t.catalog.screenRelVolumeHint],
                  ] as const
                ).map(([k, label, hint]) => (
                  <div key={k} className="screener-row">
                    <span>{label}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      aria-label={label}
                      placeholder={hint}
                      value={screen[k] ?? ''}
                      onChange={(e) => update({ screen: { ...screen, [k]: e.target.value } })}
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
                {t.catalog.total(result.data.total)}
                {mainDate && <> · {t.session.lastCloseOf(formatDate(mainDate))}</>}
              </span>
            )}
            {hasFilters && (
              <button
                type="button"
                className="link reset-filters"
                onClick={() => {
                  setSearchInput('')
                  update({ q: '', countries: [], sector: '', screen: {} })
                }}
              >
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
              <p className="empty-title">{t.catalog.noneTitle}</p>
              <p className="muted">{t.catalog.noneText}</p>
              {(q || countries.length > 0 || sector) && (
                <p className="empty-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setSearchInput('')
                      update({ q: '', countries: [], sector: '' })
                    }}
                  >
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
                    {sortHeader('name', t.catalog.colStock, 'left')}
                    <th className="left hide-mobile">{t.catalog.colPlace}</th>
                    <th className="hide-narrow">{t.catalog.colPrice}</th>
                    {sortHeader('change', t.catalog.colChange)}
                    {sortHeader('market_cap', t.catalog.colCap, 'hide-mobile')}
                    {pro && <th className="hide-mobile">{t.catalog.colPe}</th>}
                    {pro && sortHeader('from_high', t.catalog.colFromHigh, 'hide-mobile')}
                    {pro && sortHeader('rel_volume', t.catalog.colRelVolume, 'hide-mobile')}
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
                      // The whole row opens the stock; the symbol stays a real link for keyboards.
                      onClick={(e) => {
                        if (!(e.target as HTMLElement).closest('a, button')) navigate(`/stock/${encodeURIComponent(r.symbol)}`)
                      }}
                    >
                      <td className="instrument-cell">
                        <Link to={`/stock/${encodeURIComponent(r.symbol)}`}>
                          <span className="symbol">{r.symbol}</span>
                          <span className="name muted">{r.name ?? ''}</span>
                        </Link>
                      </td>
                      <td className="left hide-mobile place-cell">
                        <span>{r.country ? countryLabel(r.country) : '—'}</span>
                        <span className="muted">{r.sector ? sectorLabel(r.sector) : t.catalog.unknownSector}</span>
                      </td>
                      <td className="hide-narrow">
                        {formatEur(r.close)}
                        {r.date && r.date !== mainDate && (
                          <span className="row-date muted">
                            {sessionInProgress(r.country, r.date)
                              ? t.session.live(formatDate(r.date))
                              : t.session.closeOf(formatDate(r.date))}
                          </span>
                        )}
                      </td>
                      <td className={trendClass(r.change_percent)}>
                        {formatPercent(r.change_percent)}
                      </td>
                      <td className="muted hide-mobile">{formatCompactLocal(r.market_cap, 'EUR')}</td>
                      {pro && (
                        <td className="muted hide-mobile">
                          {r.pe != null ? r.pe.toLocaleString(intlTag(), { maximumFractionDigits: 1 }) : '—'}
                        </td>
                      )}
                      {pro && <td className="muted hide-mobile">{formatPercent(r.from_high)}</td>}
                      {pro && (
                        <td className={`hide-mobile ${(r.rel_volume ?? 0) >= 2 ? 'up' : 'muted'}`}>
                          {r.rel_volume != null ? `${r.rel_volume.toLocaleString(intlTag(), { maximumFractionDigits: 1 })}×` : '—'}
                        </td>
                      )}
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
              <button
                type="button"
                className="secondary"
                disabled={page <= 1}
                onClick={() => update({ page: page - 1 })}
              >
                {t.catalog.previous}
              </button>
              <span className="muted">
                {t.catalog.page(page, pageCount)}
              </span>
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
