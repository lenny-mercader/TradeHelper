import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import type { CompareRow, WatchFigures } from '../api'
import { best, filledSheet, SHEET, type SheetLine, sheetRow } from '../compareSheet'
import { formatEur } from '../format'
import { useT } from '../i18n/context'
import { figureCell } from './figureCell'
import { Hint } from './Hint'

type Props = {
  rows: CompareRow[]
  /** Null until they have arrived: every line then keeps its place. */
  figures: WatchFigures[] | null
  colorOf: (symbol: string) => string
  onPoint: (symbol: string | null) => void
}

/** Lines whose hint is written for the comparison (t.compare.hints). */
const HINTS: Partial<Record<SheetLine, string>> = { price: 'close', high: 'high', low: 'low', volatility: 'volatility' }

/** Advanced mode: every figure, one block per theme, the stocks side by side in each. */
export function CompareSheet({ rows, figures, colorOf, onPoint }: Props) {
  const t = useT()
  const bySymbol = new Map((figures ?? []).map((f) => [f.symbol, f]))
  const stocks = rows.map((r) => ({ r, row: sheetRow(r, bySymbol.get(r.symbol)) }))
  const blocks = figures ? filledSheet(stocks) : SHEET
  const labelOf = (line: SheetLine) =>
    line === 'high' || line === 'low' ? t.compare.metrics[line] : line === 'price' ? t.compare.metrics.close : t.watchTable.columns[line].full

  return (
    <div className="cmp-sheet" style={{ '--stocks': rows.length } as CSSProperties}>
      {blocks.map(({ group, lines }) => (
        <div key={group} className="cmp-block">
          <table className="data">
            <caption className="sr-only">
              {t.compare.caption} : {t.watchTable.groups[group]}
            </caption>
            <thead>
              <tr>
                <th scope="col">{t.watchTable.groups[group]}</th>
                {rows.map((r) => (
                  <th
                    key={r.symbol}
                    scope="col"
                    title={r.error ? t.compare.unavailable : (r.name ?? undefined)}
                    style={{ '--own': colorOf(r.symbol) } as CSSProperties}
                    onMouseEnter={() => onPoint(r.symbol)}
                    onMouseLeave={() => onPoint(null)}
                  >
                    <Link to={`/stock/${encodeURIComponent(r.symbol)}`}>{r.symbol}</Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const top = group === 'performance' ? best(stocks.map(({ row }) => row.values[line as 'perf_1m'] as number | null)) : null
                const hint = HINTS[line] && t.compare.hints[HINTS[line]]
                return (
                  <tr key={line}>
                    <th scope="row">{hint ? <Hint text={hint}>{labelOf(line)}</Hint> : labelOf(line)}</th>
                    {stocks.map(({ r, row }) => {
                      const isTop = top !== null && line !== 'high' && line !== 'low' && row.values[line] === top
                      return (
                        <td key={r.symbol} className={line === 'sector' ? 'cmp-text' : line === 'local' ? 'cmp-long' : undefined}>
                          <span className={isTop ? 'cmp-best' : undefined}>
                            {line === 'high' ? formatEur(r.high_52w) : line === 'low' ? formatEur(r.low_52w) : figureCell(line, row)}
                          </span>
                          {isTop && <span className="sr-only">{t.compare.best}</span>}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}
