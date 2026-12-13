import { type DrawingTool, TOOL_LABEL, TWO_POINTS } from '../../trading/drawings'
import type { Tool } from './useDrawingTools'

const TOOL_ICON: Record<DrawingTool, string> = {
  pen: '✎',
  trend: '╱',
  hline: '―',
  rect: '▭',
  fib: 'Fib',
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
  return (
    <div className="segmented draw-tools" role="group" aria-label="Outils de dessin">
      {(['pen', 'trend', 'hline', 'rect', 'fib', 'text'] as DrawingTool[]).map((t) => (
        <button key={t} type="button" title={TOOL_LABEL[t]} aria-pressed={tool === t} onClick={() => onPick(t)}>
          {TOOL_ICON[t]}
        </button>
      ))}
      <button
        type="button"
        title="Gomme : cliquer sur un dessin pour l’effacer"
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
  if (!tool) return null
  return (
    <p className="muted small trading-hint">
      {tool === 'eraser'
        ? 'Cliquez sur un dessin pour l’effacer.'
        : tool === 'pen'
          ? `${TOOL_LABEL[tool]} : maintiens le clic et dessine (le graphique ne se déplace plus à la souris tant que le crayon est actif).`
          : TWO_POINTS.includes(tool)
            ? `${TOOL_LABEL[tool]} : clique sur le point de départ, puis sur le point d’arrivée.`
            : `${TOOL_LABEL[tool]} : clique à l’endroit voulu.`}{' '}
      Échap pour annuler.
    </p>
  )
}
