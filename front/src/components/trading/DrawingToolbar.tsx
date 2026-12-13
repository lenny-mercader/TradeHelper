import { useMediaQuery } from '../../hooks/useMediaQuery'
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
  // G2, M8: the same "vous" as the rest of the site, and touch words on a touch screen.
  const touch = useMediaQuery('(pointer: coarse)')
  if (!tool) return null
  return (
    <p className="muted small trading-hint">
      {tool === 'eraser'
        ? `${touch ? 'Touchez' : 'Cliquez sur'} un dessin pour l’effacer.`
        : tool === 'pen'
          ? `${TOOL_LABEL[tool]} : ${touch ? 'gardez le doigt appuyé' : 'maintenez le clic'} et dessinez (le graphique ne se déplace plus tant que le crayon est actif).`
          : TWO_POINTS.includes(tool)
            ? `${TOOL_LABEL[tool]} : ${touch ? 'touchez' : 'cliquez sur'} le point de départ, puis le point d’arrivée.`
            : `${TOOL_LABEL[tool]} : ${touch ? 'touchez' : 'cliquez'} à l’endroit voulu.`}
      {!touch && ' Échap pour annuler.'}
    </p>
  )
}
