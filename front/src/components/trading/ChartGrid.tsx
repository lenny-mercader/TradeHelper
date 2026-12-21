import { useEffect, useMemo, useRef, useState } from 'react'
import { useStoredState } from '../../hooks/useStoredState'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useT } from '../../i18n/context'
import type { Messages } from '../../i18n/messages/fr'
import type { Timeframe } from '../../trading/bars'
import { saveDrawings } from '../../trading/drawings'
import { type ChartSettings, DEFAULT_SETTINGS } from '../../trading/settings'
import { SearchBox } from '../SearchBox'
import { OVERLAY_DRAWINGS_KEY, OverlayChart } from './OverlayChart'
import { DrawHub, SyncHub } from './sync'
import { TradingChart } from './TradingChart'
import { COMPARE_MAX } from '../../hooks/useCompareList'

export const MAX_CHARTS = COMPARE_MAX

/** Colors offered for drawings (null: the default colors, which follow the light/dark theme). */
const DRAW_COLORS: { value: string | null; id: keyof Messages['grid']['colors'] }[] = [
  { value: null, id: 'default' },
  { value: '#3b82f6', id: 'blue' },
  { value: '#ef4444', id: 'red' },
  { value: '#22c55e', id: 'green' },
  { value: '#f97316', id: 'orange' },
  { value: '#eab308', id: 'yellow' },
  { value: '#a855f7', id: 'purple' },
  { value: '#ec4899', id: 'pink' },
  { value: '#9ca3af', id: 'grey' },
]

type GridState = {
  sync: boolean
  /** Copy each new drawing to every chart, at the same place on screen. */
  drawAll: boolean
  /** Color of new drawings; null for the default colors. */
  drawColor: string | null
  /** All stocks on one chart, on a percentage axis, instead of one chart each. */
  overlay: boolean
  overlayTimeframe: Timeframe
  /** Per stock: chart type, time frame, indicators (kept when it is removed and added back). */
  settings: Record<string, ChartSettings>
}

const DEFAULT_GRID: GridState = {
  sync: false,
  drawAll: false,
  drawColor: null,
  overlay: false,
  overlayTimeframe: '1Y',
  settings: {},
}

type Props = {
  symbols: string[]
  onChange: (symbols: string[]) => void
  /** A close-up of the first stock: full screen from the start, and leaving it calls onLeave. */
  focus?: boolean
  onLeave?: () => void
}

/**
 * Up to 6 trading charts side by side (or all on one chart, in %), with an "add" tile, full
 * screen, synchronization and drawing options.
 */
export function ChartGrid({ symbols, onChange, focus = false, onLeave }: Props) {
  const t = useT()
  const [state, update] = useStoredState<GridState>('th:chart-grid', DEFAULT_GRID)
  const [expanded, setExpanded] = useState<string | null>(focus ? (symbols[0] ?? null) : null)
  const [adding, setAdding] = useState(false)
  // 'native': the browser's full screen; 'window': the grid covers the page (when the browser
  // refuses, e.g. inside a frame or an embedded preview).
  const [fullscreen, setFullscreen] = useState<'native' | 'window' | null>(focus ? 'window' : null)
  const rootRef = useRef<HTMLDivElement>(null)
  const touch = useMediaQuery('(pointer: coarse)')
  const hub = useMemo(() => new SyncHub(), [])
  const drawHub = useMemo(() => new DrawHub(), [])

  const shown = symbols.slice(0, MAX_CHARTS)
  const visible = expanded && shown.includes(expanded) ? [expanded] : shown
  const canAdd = shown.length < MAX_CHARTS && !expanded
  useEffect(() => {
    const onChangeFs = () =>
      setFullscreen((fs) =>
        document.fullscreenElement === rootRef.current ? 'native' : fs === 'native' ? null : fs,
      )
    document.addEventListener('fullscreenchange', onChangeFs)
    return () => document.removeEventListener('fullscreenchange', onChangeFs)
  }, [])

  // Leaving the close-up's full screen closes it.
  useEffect(() => {
    if (focus && fullscreen === null) onLeave?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, fullscreen])

  // Esc leaves the in-window full screen (the browser handles it for the native one).
  useEffect(() => {
    if (fullscreen !== 'window') return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFullscreen(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen])

  function settingsOf(symbol: string): ChartSettings {
    const saved = state.settings[symbol]
    return saved
      ? { ...DEFAULT_SETTINGS, ...saved, indicators: { ...DEFAULT_SETTINGS.indicators, ...saved.indicators } }
      : DEFAULT_SETTINGS
  }

  function patchSettings(symbol: string, patch: Partial<ChartSettings>) {
    const next = { ...state.settings, [symbol]: { ...settingsOf(symbol), ...patch } }
    // Synchronized charts share their period and bar length, or their dates could not line up.
    if (state.sync && (patch.timeframe || patch.steps)) {
      const { timeframe, steps } = next[symbol]
      for (const s of shown) next[s] = { ...settingsOf(s), ...next[s], timeframe, steps }
    }
    update({ settings: next })
  }

  function toggleSync() {
    const sync = !state.sync
    if (sync && shown.length) {
      const { timeframe, steps } = settingsOf(shown[0])
      const next = { ...state.settings }
      for (const s of shown) next[s] = { ...settingsOf(s), timeframe, steps }
      update({ sync, settings: next })
    } else {
      update({ sync })
    }
  }

  async function toggleFullscreen() {
    if (fullscreen === 'window') return setFullscreen(null)
    if (document.fullscreenElement) return void (await document.exitFullscreen().catch(() => {}))
    try {
      if (!rootRef.current?.requestFullscreen) throw new Error('unsupported')
      // Some embedded browsers leave the request pending, or accept it without ever entering
      // full screen: give up after a second and check the result.
      await Promise.race([
        rootRef.current.requestFullscreen(),
        new Promise((r) => setTimeout(r, 1000)),
      ])
      if (document.fullscreenElement !== rootRef.current) throw new Error('ignored')
    } catch {
      setFullscreen('window') // refused (frame, preview, old browser): cover the window instead
    }
  }

  function clearAllDrawings() {
    if (!window.confirm(t.grid.clearAllConfirm)) return
    drawHub.clearAll()
    // Charts hidden behind an expanded one aren't mounted: clear what they saved too.
    for (const s of shown) saveDrawings(s, [])
    saveDrawings(OVERLAY_DRAWINGS_KEY, [])
  }

  function add(symbol: string) {
    setAdding(false)
    if (!symbols.includes(symbol)) onChange([...symbols.slice(0, MAX_CHARTS - 1), symbol, ...symbols.slice(MAX_CHARTS - 1)])
  }


  const remove = (symbol: string) => {
    if (focus) return onLeave?.()
    if (expanded === symbol) setExpanded(null)
    onChange(symbols.filter((s) => s !== symbol))
  }

  const addSearch = (
    <div className="chart-add-search">
      <SearchBox placeholder={t.grid.search} onSelect={(r) => add(r.symbol)} autoFocus />
      <button type="button" className="link" onClick={() => setAdding(false)}>
        {t.grid.cancel}
      </button>
    </div>
  )

  const count = visible.length + (canAdd ? 1 : 0)
  const layout = count <= 1 ? 'one' : count === 2 ? 'two' : count <= 4 ? 'four' : 'six'

  return (
    <div
      ref={rootRef}
      className={`chart-grid-root${fullscreen ? ' is-fullscreen' : ''}${fullscreen === 'window' ? ' is-window-fullscreen' : ''}`}
    >
      <div className="toolbar chart-grid-toolbar">
        <label className="sync-toggle" title={t.grid.overlayTitle}>
          <input type="checkbox" checked={state.overlay} onChange={() => update({ overlay: !state.overlay })} />
          {t.grid.overlay}
        </label>
        {!state.overlay && (
          <>
            <label className="sync-toggle" title={t.grid.syncTitle}>
              <input type="checkbox" checked={state.sync} onChange={toggleSync} />
              {t.grid.sync}
            </label>
            <label
              className="sync-toggle"
              title={t.grid.drawAllTitle}
            >
              <input type="checkbox" checked={state.drawAll} onChange={() => update({ drawAll: !state.drawAll })} />
              {t.grid.drawAll}
            </label>
          </>
        )}
        <div className="draw-colors" role="group" aria-label={t.grid.colorLabel}>
          <span className="muted small">{t.grid.color}</span>
          {DRAW_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`color-swatch${c.value ? '' : ' default'}`}
              style={c.value ? { background: c.value } : undefined}
              title={t.grid.colors[c.id]}
              aria-label={t.grid.colors[c.id]}
              aria-pressed={state.drawColor === c.value}
              onClick={() => update({ drawColor: c.value })}
            />
          ))}
        </div>
        <button type="button" className="link" onClick={clearAllDrawings}>
          {t.grid.clearAll}
        </button>
        <span className="muted small">
          {t.grid.help(shown.length, MAX_CHARTS, touch)}
        </span>
        <button type="button" className="secondary" onClick={toggleFullscreen}>
          {fullscreen ? t.grid.exitFullscreen : t.grid.fullscreen}
        </button>
      </div>
      {symbols.length > MAX_CHARTS && (
        <p className="muted small">
          {t.grid.onlyFirst(MAX_CHARTS)}
        </p>
      )}

      {state.overlay && !focus ? (
        <div className="chart-grid chart-grid-one">
          <OverlayChart
            symbols={shown}
            timeframe={state.overlayTimeframe}
            onTimeframe={(overlayTimeframe) => update({ overlayTimeframe })}
            onRemove={remove}
            drawColor={state.drawColor}
            drawHub={drawHub}
            addSlot={
              shown.length < MAX_CHARTS &&
              (adding ? (
                addSearch
              ) : (
                <button type="button" className="link" onClick={() => setAdding(true)}>
                  {t.grid.addStock}
                </button>
              ))
            }
          />
        </div>
      ) : (
        <div className={`chart-grid chart-grid-${layout}`}>
          {visible.map((symbol) => (
            <TradingChart
              key={symbol}
              symbol={symbol}
              settings={settingsOf(symbol)}
              onSettings={(patch) => patchSettings(symbol, patch)}
              onRemove={() => remove(symbol)}
              onToggleExpand={() => setExpanded(expanded === symbol ? null : symbol)}
              expanded={expanded === symbol}
              sync={state.sync && !expanded ? hub : null}
              drawHub={drawHub}
              drawAll={state.drawAll && !expanded}
              drawColor={state.drawColor}
            />
          ))}
          {canAdd && (
            <div className="chart-add-tile">
              {adding ? (
                addSearch
              ) : (
                <button type="button" className="chart-add-button" onClick={() => setAdding(true)}>
                  <span className="chart-add-plus" aria-hidden="true">
                    +
                  </span>
                  {t.grid.addChart}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
