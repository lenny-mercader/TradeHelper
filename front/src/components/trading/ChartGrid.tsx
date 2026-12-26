import { useEffect, useMemo, useRef, useState } from 'react'
import { useProMode } from '../../hooks/useProMode'
import { useStoredState } from '../../hooks/useStoredState'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useT } from '../../i18n/context'
import type { Messages } from '../../i18n/messages/fr'
import type { Timeframe } from '../../trading/bars'
import { saveDrawings } from '../../trading/drawings'
import { type ChartSettings, DEFAULT_SETTINGS } from '../../trading/settings'
import { CompareBar } from '../CompareBar'
import { DrawingHint, DrawingToolbar } from './DrawingToolbar'
import { OVERLAY_DRAWINGS_KEY, OverlayChart } from './OverlayChart'
import { PeriodPicker } from './PeriodPicker'
import { DrawHub, SyncHub } from './sync'
import { TradingChart } from './TradingChart'
import type { Tool } from './useDrawingTools'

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
  settings: Record<string, Partial<ChartSettings>>
}

const DEFAULT_GRID: GridState = {
  sync: true,
  drawAll: false,
  drawColor: null,
  overlay: false,
  overlayTimeframe: '1Y',
  settings: {},
}

type Props = {
  symbols: string[]
  onChange: (symbols: string[]) => void
  /** The color of each stock (a CSS value), the same as in the comparator's overview. */
  colorOf: (symbol: string) => string
  /** A close-up of the first stock: full screen from the start, and leaving it calls onLeave. */
  focus?: boolean
  onLeave?: () => void
}

/** Simple mode starts from a plain line; whatever the visitor picks on an enlarged chart is kept. */
const SIMPLE_SETTINGS: ChartSettings = {
  ...DEFAULT_SETTINGS,
  type: 'area',
  indicators: { ...DEFAULT_SETTINGS.indicators, volume: false },
}

/**
 * The compared stocks as trading charts, side by side or all on one chart in %. The stocks, the
 * period and the drawing tools are set once, above, for every chart. Simple mode keeps the lines
 * and their period; the tools come with an enlarged chart, or in advanced mode.
 */
export function ChartGrid({ symbols, onChange, colorOf, focus = false, onLeave }: Props) {
  const t = useT()
  const pro = useProMode()
  const [state, update] = useStoredState<GridState>('th:chart-grid', DEFAULT_GRID)
  const [picked, setExpanded] = useState<string | null>(focus ? (symbols[0] ?? null) : null)
  // 'native': the browser's full screen; 'window': the grid covers the page (when the browser
  // refuses, e.g. inside a frame or an embedded preview).
  const [fullscreen, setFullscreen] = useState<'native' | 'window' | null>(focus ? 'window' : null)
  const [tool, setTool] = useState<Tool | null>(null)
  const [pointed, setPointed] = useState<string | null>(null)
  const [changes, setChanges] = useState<Record<string, number | null>>({})
  const rootRef = useRef<HTMLDivElement>(null)
  const touch = useMediaQuery('(pointer: coarse)')
  const phone = useMediaQuery('(max-width: 767px)')
  const hub = useMemo(() => new SyncHub(), [])
  const drawHub = useMemo(() => new DrawHub(), [])

  const expanded = picked && symbols.includes(picked) ? picked : null
  const visible = expanded ? [expanded] : symbols
  const overlay = state.overlay && !focus && symbols.length > 1
  const tools = pro || expanded !== null
  const several = visible.length > 1 && !overlay
  // One period for all: always in simple mode, a choice in advanced mode.
  const sync = state.sync || !pro
  const lead = sync ? symbols[0] : visible[0]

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

  // Esc puts the tool in hand down, then leaves the in-window full screen (the browser handles it
  // for the native one). A chart with a drawing in progress has already taken the key for itself.
  useEffect(() => {
    if (!tool && fullscreen !== 'window') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (tool) setTool(null)
      else setFullscreen(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen, tool])

  // Kept from one render to the next: a chart is drawn again when its settings change.
  const key = symbols.join(',')
  const own = useMemo(() => {
    const base = pro ? DEFAULT_SETTINGS : SIMPLE_SETTINGS
    return new Map(
      key.split(',').map((symbol): [string, ChartSettings] => {
        const saved = state.settings[symbol]
        return [symbol, saved ? { ...base, ...saved, indicators: { ...base.indicators, ...saved.indicators } } : base]
      }),
    )
  }, [key, pro, state.settings])
  const settingsOf = (symbol: string) => own.get(symbol) ?? DEFAULT_SETTINGS

  const period = lead ? { timeframe: settingsOf(lead).timeframe, steps: settingsOf(lead).steps } : null
  const shownSettings = (symbol: string): ChartSettings =>
    sync && period ? { ...settingsOf(symbol), ...period } : settingsOf(symbol)

  function patchSettings(targets: string[], patch: Partial<ChartSettings>) {
    const next = { ...state.settings }
    for (const s of targets) next[s] = { ...next[s], ...patch }
    update({ settings: next })
  }

  // Synchronized charts share their period and bar length, or their dates could not line up.
  const setPeriod = (patch: Partial<ChartSettings>) => patchSettings(sync ? symbols : visible, { ...period, ...patch })

  function toggleSync() {
    // Either way the charts start from the period they show.
    const next = { ...state.settings }
    for (const s of symbols) next[s] = { ...next[s], ...period }
    update({ sync: !state.sync, settings: next })
  }

  function pickView(next: { overlay: boolean }) {
    setTool(null)
    setExpanded(null)
    update(next)
  }

  function toggleExpand(symbol: string) {
    setTool(null)
    setExpanded(expanded ? null : symbol)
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
    for (const s of symbols) saveDrawings(s, [])
    saveDrawings(OVERLAY_DRAWINGS_KEY, [])
  }

  function changeSymbols(next: string[]) {
    // A stock just added is to be seen, not hidden behind the enlarged one.
    if (next.length > symbols.length) setExpanded(null)
    onChange(next)
  }

  const overlayTimeframe = sync && period ? period.timeframe : state.overlayTimeframe

  // On a phone, under the charts, which are what the page is opened for.
  const fullButton = (
    <button type="button" className="secondary chart-grid-full" onClick={toggleFullscreen}>
      {fullscreen ? t.grid.exitFullscreen : t.grid.fullscreen}
    </button>
  )

  return (
    <div
      ref={rootRef}
      className={`chart-grid-root${fullscreen ? ' is-fullscreen' : ''}${fullscreen === 'window' ? ' is-window-fullscreen' : ''}`}
    >
      {!focus && (
        <CompareBar
          symbols={symbols}
          onChange={changeSymbols}
          colorOf={colorOf}
          changes={overlay ? changes : {}}
          onPoint={setPointed}
        />
      )}

      <div className="toolbar chart-grid-toolbar">
        {!focus && symbols.length > 1 && (
          <div className="segmented" role="group" aria-label={t.compare.charts}>
            <button type="button" aria-pressed={!overlay} onClick={() => pickView({ overlay: false })}>
              {t.grid.sideBySide}
            </button>
            <button type="button" title={t.grid.overlayTitle} aria-pressed={overlay} onClick={() => pickView({ overlay: true })}>
              {t.grid.overlay}
            </button>
          </div>
        )}
        {overlay ? (
          <PeriodPicker
            value={{ timeframe: overlayTimeframe }}
            onChange={({ timeframe }) =>
              timeframe && (sync ? setPeriod({ timeframe }) : update({ overlayTimeframe: timeframe }))
            }
            withSteps={false}
          />
        ) : (
          period && (sync || visible.length === 1) && <PeriodPicker value={period} onChange={setPeriod} withSteps={tools} />
        )}
        {pro && several && (
          <label className="sync-toggle" title={t.grid.syncTitle}>
            <input type="checkbox" checked={state.sync} onChange={toggleSync} />
            {t.grid.sync}
          </label>
        )}
        {(!phone || fullscreen) && fullButton}
      </div>

      {tools && (
        <div className="toolbar chart-grid-toolbar chart-grid-drawing">
          <DrawingToolbar tool={tool} onPick={setTool} />
          <div className="draw-colors" role="group" aria-label={t.grid.colorLabel}>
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
          {several && (
            <label className="sync-toggle" title={t.grid.drawAllTitle}>
              <input type="checkbox" checked={state.drawAll} onChange={() => update({ drawAll: !state.drawAll })} />
              {t.grid.drawAll}
            </label>
          )}
          <button type="button" className="link" onClick={clearAllDrawings}>
            {t.grid.clearAll}
          </button>
        </div>
      )}
      {tools && <DrawingHint tool={tool} />}

      <div className="chart-grid" data-count={overlay ? 1 : visible.length}>
        {overlay ? (
          <OverlayChart
            symbols={symbols}
            timeframe={overlayTimeframe}
            colorOf={colorOf}
            onLegend={setChanges}
            active={pointed}
            tool={tools ? tool : null}
            drawColor={state.drawColor}
            drawHub={drawHub}
          />
        ) : (
          visible.map((symbol) => (
            <TradingChart
              key={symbol}
              symbol={symbol}
              settings={shownSettings(symbol)}
              onSettings={(patch) => patchSettings([symbol], patch)}
              onToggleExpand={focus ? undefined : () => toggleExpand(symbol)}
              expanded={expanded === symbol}
              tools={tools}
              ownPeriod={!sync && several}
              color={focus ? undefined : colorOf(symbol)}
              sync={sync && several ? hub : null}
              drawHub={drawHub}
              drawAll={state.drawAll && several}
              drawColor={state.drawColor}
              tool={tools ? tool : null}
            />
          ))
        )}
      </div>
      <div className="muted small chart-grid-help">
        <span>{t.grid.help(touch)}</span>
        {phone && fullButton}
      </div>
    </div>
  )
}
