import { type RefObject } from 'react'
import type { Navigation } from '../trading/navigate'
import { useT } from '../i18n/context'

type Props = {
  nav: RefObject<Navigation | null>
  /** The visitor left the starting view: the way back shows. */
  moved: boolean
  /** Logarithmic axis on or off; no switch when left out. */
  log?: boolean
  onLog?: (log: boolean) => void
}

/** Zoom, back to the starting view and kind of axis, over the bottom of a chart. */
export function ChartControls({ nav, moved, log, onLog }: Props) {
  const c = useT().chartNav
  return (
    <div className={`chart-nav${moved ? ' is-moved' : ''}`} role="group" aria-label={c.label}>
      <button type="button" className="chart-nav-zoom" title={c.zoomOut} aria-label={c.zoomOut} onClick={() => nav.current?.zoom(1.5)}>
        −
      </button>
      <button type="button" className="chart-nav-zoom" title={c.zoomIn} aria-label={c.zoomIn} onClick={() => nav.current?.zoom(1 / 1.5)}>
        +
      </button>
      {moved && (
        <button type="button" title={c.resetHint} onClick={() => nav.current?.reset()}>
          <span aria-hidden="true">↺</span> {c.reset}
        </button>
      )}
      {onLog && (
        <button type="button" className="chart-nav-log" title={c.logHint} aria-pressed={log} onClick={() => onLog(!log)}>
          Log
        </button>
      )}
    </div>
  )
}
