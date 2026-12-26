import { useAuth } from '@clerk/react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, type Period, type Quote } from '../api'
import { assignSlot, SERIES_SLOTS, seriesColor } from '../chartColors'
import { ColumnPicker } from '../components/ColumnPicker'
import { PerformanceChart } from '../components/PerformanceChart'
import { QuoteTable } from '../components/QuoteTable'
import { SearchBox } from '../components/SearchBox'
import { SelectionList } from '../components/SelectionList'
import { SignInPrompt } from '../components/SignInPrompt'
import { Status } from '../components/Status'
import { WatchFilters } from '../components/WatchFilters'
import { WatchTable } from '../components/WatchTable'
import { useApi } from '../hooks/useApi'
import { usePolling } from '../hooks/usePolling'
import { useProMode } from '../hooks/useProMode'
import { compareUrl } from '../hooks/useCompareList'
import { markFollowed } from '../hooks/useFollowed'
import { useStoredState } from '../hooks/useStoredState'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { formatDate, mostCommonDate } from '../format'
import { useT } from '../i18n/context'
import {
  COLUMNS,
  type ColumnStates,
  columnState,
  countFilters,
  type Filters,
  matches,
  nextSort,
  readFilters,
  rowOf,
  type Sort,
  type SortKey,
  sortRows,
  type WatchRow,
  writeFilters,
} from '../watchTable'
import { countryLabel } from '../countryGroups'
import { sectorLabel } from '../sectors'

const DEFAULT_CHECKED = 3

/** The table's layout, kept for the next visit (its filters are in the address, like the catalogue's). */
type TableState = { columns: ColumnStates; sort: Sort }
const DEFAULT_TABLE: TableState = { columns: {}, sort: { by: 'name', order: 'asc' } }
/** What simple mode's table can be sorted by. */
const SIMPLE_SORTS: SortKey[] = ['name', 'price', 'change']

type ViewState = {
  /** null until the user changes the selection: the first DEFAULT_CHECKED stocks are used. */
  selected: string[] | null
  period: Period
  /** Color slot of each symbol, kept so a stock keeps its color. */
  slots: Record<string, number>
}

// Not persisted on purpose: the page always opens on the list, whatever was last chosen.
const DEFAULT_VIEW: ViewState = { selected: null, period: '1Y', slots: {} }

/** Slots for the current selection: stored ones when still free, otherwise the first free one. */
function resolveSlots(selected: string[], stored: Record<string, number>) {
  const slots: Record<string, number> = { ...stored }
  const placed: string[] = []
  for (const symbol of selected) {
    const slot = assignSlot(symbol, slots, placed)
    if (slot !== null) slots[symbol] = slot
    placed.push(symbol)
  }
  return slots
}

function ChartView({
  quotes,
  state,
  update,
}: {
  quotes: Quote[]
  state: ViewState
  update: (patch: Partial<ViewState>) => void
}) {
  const t = useT()
  const [panelOpen, setPanelOpen] = useState(false)
  const symbols = quotes.map((q) => q.symbol)
  const selected = (state.selected ?? symbols.slice(0, DEFAULT_CHECKED)).filter((s) =>
    symbols.includes(s),
  )
  const key = selected.join(',')
  const slots = resolveSlots(selected, state.slots)
  const colorOf = (symbol: string) => seriesColor(slots[symbol] ?? 0)

  const performance = useApi(
    key ? `${key}|${state.period}` : null,
    () => api.performance(selected, state.period),
    { keepPrevious: true },
  )
  // Without the stocks just unticked, whose curves are still in the previous answer.
  const shown = useMemo(() => {
    const picked = new Set(key.split(','))
    return performance.data && {
      ...performance.data,
      series: performance.data.series.filter((s) => picked.has(s.symbol)),
    }
  }, [performance.data, key])
  const changes = Object.fromEntries(
    (shown?.series ?? []).map((s) => [s.symbol, s.values.findLast((v) => v !== null) ?? null]),
  )

  function toggle(symbol: string) {
    if (selected.includes(symbol)) {
      update({ selected: selected.filter((s) => s !== symbol), slots })
      return
    }
    if (selected.length >= SERIES_SLOTS) return
    const slot = assignSlot(symbol, slots, selected)
    if (slot === null) return
    update({ selected: [...selected, symbol], slots: { ...slots, [symbol]: slot } })
  }

  const list = (
    <SelectionList
      quotes={quotes}
      selected={selected}
      max={SERIES_SLOTS}
      colorOf={colorOf}
      changes={changes}
      onToggle={toggle}
    />
  )

  return (
    <div className="perf-layout">
      <div className="perf-main">
        <button
          type="button"
          className="secondary panel-toggle"
          aria-label={t.watchlist.chooseShown}
          aria-expanded={panelOpen}
          onClick={() => setPanelOpen(true)}
        >
          {t.watchlist.shownButton(selected.length, SERIES_SLOTS)}
        </button>
        <PerformanceChart
          symbols={selected}
          data={{ data: shown, loading: performance.loading, error: performance.error }}
          period={state.period}
          onPeriodChange={(period) => update({ period })}
          colorOf={colorOf}
        />
      </div>

      {/* Desktop: fixed column on the right. */}
      <aside className="perf-side">{list}</aside>

      {/* Phone: the same list in a panel sliding from the right. */}
      {panelOpen && (
        <div className="drawer-backdrop" onClick={() => setPanelOpen(false)}>
          <aside
            className="drawer"
            role="dialog"
            aria-label={t.watchlist.shown}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="link drawer-close"
              aria-label={t.watchlist.close}
              onClick={() => setPanelOpen(false)}
            >
              ✕
            </button>
            {list}
          </aside>
        </div>
      )}
    </div>
  )
}

export function WatchlistPage() {
  const t = useT()
  useDocumentTitle(t.watchlist.title)
  const { isLoaded, isSignedIn, userId } = useAuth()
  if (!isLoaded) return <p className="muted">{t.watchlist.loading}</p>
  if (!isSignedIn) {
    return (
      <>
        <header className="page-intro">
          <span className="eyebrow">{t.watchlist.eyebrow}</span>
          <h1>{t.watchlist.title}</h1>
        </header>
        <SignInPrompt
          title={t.watchlist.pitchTitle}
          message={t.watchlist.pitch}
          points={t.watchlist.pitchPoints}
        />
      </>
    )
  }
  return <Watchlist userId={userId} />
}

/** The stocks the user follows: as a list, or their curves together. */
export function Watchlist({ userId }: { userId: string }) {
  const t = useT()
  const pro = useProMode()
  // Live prices: refetched every 3 minutes, like the stock page.
  const tick = usePolling(180_000, true)
  const watchlist = useApi(`watchlist:${userId}:${tick}`, api.watchlist, { keepPrevious: true })
  const [viewState, updateView] = useStoredState<ViewState>(
    `tradehelper:watchlist-view:${userId}`,
    DEFAULT_VIEW,
  )
  const [table, updateTable] = useStoredState<TableState>(`tradehelper:watch-table:${userId}`, DEFAULT_TABLE)
  const [params, setParams] = useSearchParams()
  const [panel, setPanel] = useState<'filters' | 'columns' | null>(null)
  // Asked for once per list, not with each refresh of the prices: they change once a day.
  const followed = (watchlist.data ?? []).map((q) => q.symbol).join(',')
  const figures = useApi(pro && followed ? `watch-figures:${userId}:${followed}` : null, api.watchFigures, { keepPrevious: true })
  // Always starts on "Liste" on every visit; not remembered across page loads.
  const [view, setView] = useState<'list' | 'chart'>('list')
  const [pending, setPending] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [removed, setRemoved] = useState<{ symbol: string; favorite: boolean } | null>(null)
  // Shows a toggled favorite instantly instead of waiting for the round trip + refetch.
  const [favoriteOverrides, setFavoriteOverrides] = useState<Record<string, boolean>>({})
  // Fresh data (after any reload) replaces the optimistic guess; adjusted during render
  // (React's recommended pattern), not in an effect, so it lands before the browser paints.
  const [lastWatchlistData, setLastWatchlistData] = useState(watchlist.data)
  if (watchlist.data !== lastWatchlistData) {
    setLastWatchlistData(watchlist.data)
    setFavoriteOverrides({})
  }

  async function run(label: string, action: () => Promise<unknown>) {
    setPending(label)
    setActionError(null)
    try {
      await action()
      watchlist.reload()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err))
    } finally {
      setPending(null)
    }
  }

  async function toggleFavorite(symbol: string, favorite: boolean) {
    setFavoriteOverrides((o) => ({ ...o, [symbol]: favorite }))
    setActionError(null)
    try {
      await (favorite ? api.favorite(symbol) : api.unfavorite(symbol))
      watchlist.reload()
    } catch (err) {
      // Drop the optimistic guess for this symbol and report the real state.
      setFavoriteOverrides((o) => {
        const { [symbol]: _removed, ...rest } = o
        return rest
      })
      setActionError(err instanceof Error ? err.message : String(err))
    }
  }

  const quotes = (watchlist.data ?? []).map((q) =>
    q.symbol in favoriteOverrides ? { ...q, favorite: favoriteOverrides[q.symbol] } : q,
  )
  const symbols = quotes.map((q) => q.symbol)

  // Advanced mode: each stock with its figures; the filters only apply there.
  const bySymbol = new Map((figures.data ?? []).map((f) => [f.symbol, f]))
  const rows = quotes.map((q) => rowOf(q, pro ? bySymbol.get(q.symbol) : undefined))
  const filters = readFilters(params)
  const filterCount = pro ? countFilters(filters) : 0
  const setFilters = (next: Filters) => setParams(writeFilters(next), { replace: true })
  const sort: Sort = pro || SIMPLE_SORTS.includes(table.sort.by) ? table.sort : DEFAULT_TABLE.sort
  const label = (row: WatchRow, by: SortKey) => {
    if (by === 'name') return pro ? row.quote.symbol : (row.quote.name ?? row.quote.symbol)
    const value = String(row.values[by])
    return by === 'sector' ? sectorLabel(value) : countryLabel(value)
  }
  const shownRows = sortRows(filterCount ? rows.filter((r) => matches(r, filters)) : rows, sort, label)
  const session = mostCommonDate(shownRows.map((r) => r.quote.date))
  const onSort = (by: SortKey) => updateTable({ sort: nextSort(sort, by) })
  // The comparison takes the stocks on screen: filtering is a way to choose them.
  const compared = (view === 'list' ? shownRows.map((r) => r.quote.symbol) : symbols).slice(0, 10)
  const actions = {
    favoriteCount: quotes.filter((q) => q.favorite).length,
    onToggleFavorite: toggleFavorite,
    onRemove: (symbol: string) => {
      const favorite = quotes.find((q) => q.symbol === symbol)?.favorite ?? false
      run(t.watchlist.removing(symbol), async () => {
        await api.unfollow(symbol)
        markFollowed(symbol, false)
        // Removing is one click: it can be undone from the message above (E2).
        setRemoved({ symbol, favorite })
      })
    },
  }

  return (
    <div className="follow">
      <div className="page-head">
        <h1>{t.watchlist.title}</h1>
        <div className="segmented" role="group" aria-label={t.watchlist.viewLabel}>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
            {t.watchlist.viewList}
          </button>
          <button type="button" aria-pressed={view === 'chart'} onClick={() => setView('chart')}>
            {t.watchlist.viewChart}
          </button>
        </div>
      </div>
      <div className="toolbar">
        <SearchBox
          placeholder={t.watchlist.add}
          onSelect={(r) => {
            // Back in the list by hand: nothing left to undo.
            if (removed?.symbol === r.symbol) setRemoved(null)
            run(t.watchlist.adding(r.symbol), () =>
              api.follow(r.symbol).then(() => markFollowed(r.symbol, true)),
            )
          }}
        />
        {pro && view === 'list' && quotes.length > 0 && (
          <>
            <button type="button" className="secondary" aria-expanded={panel === 'filters'} onClick={() => setPanel(panel === 'filters' ? null : 'filters')}>
              {t.catalog.filters}
              {filterCount > 0 && ` (${filterCount})`}
            </button>
            <button type="button" className="secondary" aria-expanded={panel === 'columns'} onClick={() => setPanel(panel === 'columns' ? null : 'columns')}>
              {t.watchTable.columnsButton(
                COLUMNS.filter((id) => columnState(table.columns, id) !== 'hidden').length,
                COLUMNS.length,
              )}
            </button>
          </>
        )}
        {compared.length > 1 && (
          <Link className="button secondary" to={compareUrl(compared)}>
            {t.watchlist.compare(compared.length)}
          </Link>
        )}
      </div>

      <div aria-live="polite">
        {pending && <p className="status muted">{pending}</p>}
        {removed && !pending && (
          <p className="status undo-note">
            {t.watchlist.removed(removed.symbol)}{' '}
            <button
              type="button"
              className="link"
              onClick={() => {
                const { symbol, favorite } = removed
                setRemoved(null)
                run(t.watchlist.restoring(symbol), async () => {
                  await api.follow(symbol)
                  markFollowed(symbol, true)
                  if (favorite) await api.favorite(symbol)
                })
              }}
            >
              {t.watchlist.undo}
            </button>
          </p>
        )}
      </div>
      {actionError && (
        <p className="status status-error" role="alert" title={actionError}>
          {t.watchlist.failed}
        </p>
      )}
      <Status loading={watchlist.loading && !watchlist.data} error={watchlist.error} />
      {watchlist.data?.length === 0 && (
        <div className="panel empty-state empty-panel">
          <p className="muted">
            {t.watchlist.emptyBefore}
            <Link to="/catalog">{t.watchlist.emptyLink}</Link>
            {t.watchlist.emptyAfter}
          </p>
        </div>
      )}

      {quotes.length > 0 && view === 'list' && !pro && (
        <QuoteTable quotes={shownRows.map((r) => r.quote)} sort={sort} onSort={onSort} {...actions} />
      )}
      {quotes.length > 0 && view === 'list' && pro && (
        <>
          {panel === 'filters' && (
            <WatchFilters rows={rows} filters={filters} onChange={setFilters} onClear={() => setParams({}, { replace: true })} />
          )}
          {panel === 'columns' && (
            <ColumnPicker columns={table.columns} onChange={(columns) => updateTable({ columns })} />
          )}
          {filterCount > 0 && (
            <p className="muted small watch-count" role="status">
              {t.watchTable.shownOf(shownRows.length, rows.length)}
              {panel !== 'filters' && (
                <button type="button" className="link" onClick={() => setParams({}, { replace: true })}>
                  {t.catalog.clearFilters}
                </button>
              )}
            </p>
          )}
          {figures.error && <p className="muted small">{t.watchTable.failed}</p>}
          {shownRows.length > 0 ? (
            <WatchTable
              rows={shownRows}
              columns={table.columns}
              onColumn={(id, state) => updateTable({ columns: { ...table.columns, [id]: state } })}
              sort={sort}
              onSort={onSort}
              {...actions}
            />
          ) : (
            <div className="panel empty-state empty-panel">
              <p className="muted">{t.watchTable.noneMatch}</p>
            </div>
          )}
        </>
      )}
      {quotes.length > 0 && view === 'chart' && (
        <ChartView quotes={quotes} state={viewState} update={updateView} />
      )}
      {quotes.length > 0 && (
        <p className="muted small follow-note">
          {pro && view === 'list' && session && `${t.quoteTable.session} : ${formatDate(session)}. `}
          {t.watchlist.updated}
          {pro && view === 'list' && ` ${t.watchTable.note}`}
        </p>
      )}
    </div>
  )
}
