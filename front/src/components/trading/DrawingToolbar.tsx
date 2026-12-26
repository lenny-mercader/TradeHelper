import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useT } from '../../i18n/context'
import { type DrawingTool, pointsOf } from '../../trading/drawings'
import type { Tool } from './useDrawingTools'

const TOOL_ICON: Record<DrawingTool, string> = {
  pen: '✎',
  trend: '╱',
  ray: '↗',
  extended: '⤢',
  hline: '―',
  vline: '│',
  arrow: '➔',
  channel: '⫽',
  rect: '▭',
  fib: 'Fib',
  measure: '⇕',
  text: 'T',
}

/** The drawing tools, one set for all the charts of the grid. */
export function DrawingToolbar({
  tool,
  onPick,
}: {
  tool: Tool | null
  /** The tool chosen; null when the one in hand is put down. */
  onPick: (tool: Tool | null) => void
}) {
  const t = useT()
  return (
    <div className="segmented draw-tools" role="group" aria-label={t.draw.toolsLabel}>
      {(Object.keys(TOOL_ICON) as DrawingTool[]).map((id) => (
        <button key={id} type="button" title={t.draw.tools[id]} aria-pressed={tool === id} onClick={() => onPick(tool === id ? null : id)}>
          {TOOL_ICON[id]}
        </button>
      ))}
      <button
        type="button"
        title={t.draw.eraserTitle}
        aria-pressed={tool === 'eraser'}
        onClick={() => onPick(tool === 'eraser' ? null : 'eraser')}
      >
        ⌫
      </button>
    </div>
  )
}

/** Erases what is drawn on one chart; there only when something is. */
export function ClearDrawings({ count, label, onClear }: { count: number; label: string; onClear: () => void }) {
  if (!count) return null
  return (
    <button
      type="button"
      className="icon-button"
      title={label}
      aria-label={label}
      onClick={() => window.confirm(`${label} (${count}) ?`) && onClear()}
    >
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
        <path d="M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.7 9h6.6l.7-9M6.7 7v4M9.3 7v4" />
      </svg>
    </button>
  )
}

/** One line under the toolbar explaining the active tool. */
export function DrawingHint({ tool }: { tool: Tool | null }) {
  // G2, M8: the same "vous" as the rest of the site, and touch words on a touch screen.
  const t = useT()
  const touch = useMediaQuery('(pointer: coarse)')
  if (!tool) return null
  return (
    <p className="muted small trading-hint">
      {tool === 'eraser'
        ? t.draw.eraser(touch)
        : tool === 'pen'
          ? t.draw.pen(t.draw.tools[tool], touch)
          : pointsOf(tool) === 3
            ? t.draw.threePoints(t.draw.tools[tool], touch)
            : pointsOf(tool) === 2
              ? t.draw.twoPoints(t.draw.tools[tool], touch)
              : t.draw.onePoint(t.draw.tools[tool], touch)}
      {!touch && t.draw.escape}
    </p>
  )
}
