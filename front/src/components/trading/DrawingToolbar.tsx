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

/** The drawing tool buttons of a chart toolbar. */
export function DrawingToolbar({
  tool,
  onPick,
  count,
  onClear,
  clearLabel,
}: {
  tool: Tool | null
  onPick: (tool: Tool) => void
  count: number
  onClear: () => void
  clearLabel: string
}) {
  const t = useT()
  return (
    <div className="segmented draw-tools" role="group" aria-label={t.draw.toolsLabel}>
      {(Object.keys(TOOL_ICON) as DrawingTool[]).map((id) => (
        <button key={id} type="button" title={t.draw.tools[id]} aria-pressed={tool === id} onClick={() => onPick(id)}>
          {TOOL_ICON[id]}
        </button>
      ))}
      <button
        type="button"
        title={t.draw.eraserTitle}
        aria-pressed={tool === 'eraser'}
        onClick={() => onPick('eraser')}
      >
        ⌫
      </button>
      <button
        type="button"
        title={clearLabel}
        disabled={count === 0}
        onClick={() => window.confirm(`${clearLabel} (${count}) ?`) && onClear()}
      >
        🗑
      </button>
    </div>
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
