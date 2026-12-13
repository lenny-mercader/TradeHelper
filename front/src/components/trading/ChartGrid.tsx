import { useEffect, useMemo, useRef, useState } from 'react'
import { useStoredState } from '../../hooks/useStoredState'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import type { Timeframe } from '../../trading/bars'
import { saveDrawings } from '../../trading/drawings'
import { type ChartSettings, DEFAULT_SETTINGS } from '../../trading/settings'
import { SearchBox } from '../SearchBox'
import { OVERLAY_DRAWINGS_KEY, OverlayChart } from './OverlayChart'
import { DrawHub, SyncHub } from './sync'
import { TradingChart } from './TradingChart'

export const MAX_CHARTS = 6

/** Colors offered for drawings (null: the default colors, which follow the light/dark theme). */
const DRAW_COLORS: { value: string | null; label: string }[] = [
  { value: null, label: 'Couleurs par défaut' },
  { value: '#3b82f6', label: 'Bleu' },
  { value: '#ef4444', label: 'Rouge' },
  { value: '#22c55e', label: 'Vert' },
  { value: '#f97316', label: 'Orange' },
  { value: '#eab308', label: 'Jaune' },
  { value: '#a855f7', label: 'Violet' },
  { value: '#ec4899', label: 'Rose' },
  { value: '#9ca3af', label: 'Gris' },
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
}

/**
 * Up to 6 trading charts side by side (or all on one chart, in %), with an "add" tile, full
 * screen, synchronization and drawing options.
 */
export function ChartGrid({ symbols, onChange }: Props) {
  const [state, update] = useStoredState<GridState>('th:chart-grid', DEFAULT_GRID)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // 'native': the browser's full screen; 'window': the grid covers the page (when the browser
  // refuses, e.g. inside a frame or an embedded preview).
  const [fullscreen, setFullscreen] = useState<'native' | 'window' | null>(null)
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
    // Synchronized charts share their time frame, or their dates could not line up.
    if (state.sync && patch.timeframe) {
      for (const s of shown) next[s] = { ...settingsOf(s), ...next[s], timeframe: patch.timeframe }
    }
    update({ settings: next })
  }

  function toggleSync() {
    const sync = !state.sync
    if (sync && shown.length) {
      const timeframe = settingsOf(shown[0]).timeframe
      const next = { ...state.settings }
      for (const s of shown) next[s] = { ...settingsOf(s), timeframe }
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
    if (!window.confirm('Effacer tous les dessins de tous les graphiques de la grille ? C’est définitif.')) return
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
    if (expanded === symbol) setExpanded(null)
    onChange(symbols.filter((s) => s !== symbol))
  }

  const addSearch = (
    <div className="chart-add-search">
      <SearchBox placeholder="Nom ou symbole de l’action…" onSelect={(r) => add(r.symbol)} autoFocus />
      <button type="button" className="link" onClick={() => setAdding(false)}>
        Annuler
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
        <label className="sync-toggle" title="Toutes les actions sur un seul graphique, axe en % depuis le début de la zone affichée">
          <input type="checkbox" checked={state.overlay} onChange={() => update({ overlay: !state.overlay })} />
          Courbes superposées (%)
        </label>
        {!state.overlay && (
          <>
            <label className="sync-toggle" title="Même unité de temps et même période sur tous les graphiques, réticule commun">
              <input type="checkbox" checked={state.sync} onChange={toggleSync} />
              Synchroniser les graphiques
            </label>
            <label
              className="sync-toggle"
              title="Un dessin tracé sur un graphique est recopié sur les autres, au même endroit de l’écran"
            >
              <input type="checkbox" checked={state.drawAll} onChange={() => update({ drawAll: !state.drawAll })} />
              Dessiner sur tous les graphiques
            </label>
          </>
        )}
        <div className="draw-colors" role="group" aria-label="Couleur des nouveaux dessins">
          <span className="muted small">Couleur :</span>
          {DRAW_COLORS.map((c) => (
            <button
              key={c.label}
              type="button"
              className={`color-swatch${c.value ? '' : ' default'}`}
              style={c.value ? { background: c.value } : undefined}
              title={c.label}
              aria-label={c.label}
              aria-pressed={state.drawColor === c.value}
              onClick={() => update({ drawColor: c.value })}
            />
          ))}
        </div>
        <button type="button" className="link" onClick={clearAllDrawings}>
          Effacer tous les dessins
        </button>
        <span className="muted small">
          {shown.length}/{MAX_CHARTS} actions · {touch ? 'pincez pour zoomer' : 'molette pour zoomer'}, glissez pour
          vous déplacer
        </span>
        <button type="button" className="secondary" onClick={toggleFullscreen}>
          {fullscreen ? 'Quitter le plein écran' : 'Plein écran'}
        </button>
      </div>
      {symbols.length > MAX_CHARTS && (
        <p className="muted small">
          Seules les {MAX_CHARTS} premières actions du comparateur sont affichées en graphique.
        </p>
      )}

      {state.overlay ? (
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
                  + Ajouter une action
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
                  Ajouter une action à afficher
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
