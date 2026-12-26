import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'
import type { CompareRow } from '../api'
import { best, yearPosition } from '../compareSheet'
import { formatEur, formatPercent, formatRatio, trendClass } from '../format'
import { useT } from '../i18n/context'
import { Hint } from './Hint'

type Props = {
  rows: CompareRow[]
  /** Stocks just added, still being loaded. */
  pending: string[]
  colorOf: (symbol: string) => string
  onPoint: (symbol: string | null) => void
}

const PERFS = ['perf_1m', 'perf_1y', 'perf_5y'] as const

/**
 * Simple mode: one line per stock, the few figures that tell them apart. On a phone each line
 * becomes a small card, its labels beside the figures, so nothing is out of sight on the right
 * (the roles keep it a table for screen readers whatever its layout).
 */
export function CompareTable({ rows, pending, colorOf, onPoint }: Props) {
  const t = useT()
  const titles = t.watchTable.columns
  const tops = PERFS.map((id) => best(rows.map((r) => r[id])))
  const hinted = (id: string, label: ReactNode) => (t.compare.hints[id] ? <Hint text={t.compare.hints[id]!}>{label}</Hint> : label)
  const volatility = hinted('volatility', titles.volatility.short)
  const head = (symbol: string, name: string | null) => (
    <th scope="row" role="rowheader" className="left" style={{ '--own': colorOf(symbol) } as CSSProperties}>
      <Link to={`/stock/${encodeURIComponent(symbol)}`}>
        <span className="cmp-name">{name ?? symbol}</span>
        {name && <span className="muted">{symbol}</span>}
      </Link>
    </th>
  )
  return (
    <div className="table-wrap cmp-table-wrap">
      <table className="data cmp-table" role="table">
        <caption className="sr-only">{t.compare.caption}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader" className="left">{t.quoteTable.stock}</th>
            <th scope="col" role="columnheader">{hinted('close', titles.price.short)}</th>
            {PERFS.map((id) => (
              <th key={id} scope="col" role="columnheader">{titles[id].short}</th>
            ))}
            <th scope="col" role="columnheader">{volatility}</th>
            <th scope="col" role="columnheader" className="cmp-year">{titles.range.short}</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((r) => {
            const at = yearPosition(r)
            return (
              <tr key={r.symbol} role="row" onMouseEnter={() => onPoint(r.symbol)} onMouseLeave={() => onPoint(null)}>
                {head(r.symbol, r.name)}
                {r.error ? (
                  <td role="cell" colSpan={6} className="muted cmp-wide" title={r.error}>{t.compare.unavailable}</td>
                ) : (
                  <>
                    <td role="cell">{formatEur(r.close)}</td>
                    {PERFS.map((id, i) => {
                      const top = tops[i] !== null && r[id] === tops[i]
                      return (
                        <td key={id} role="cell" className={trendClass(r[id])}>
                          <span className="cmp-label" aria-hidden="true">{titles[id].short}</span>
                          <span className={top ? 'cmp-best' : undefined}>{formatPercent(r[id])}</span>
                          {top && <span className="sr-only">{t.compare.best}</span>}
                        </td>
                      )
                    })}
                    <td role="cell">
                      <span className="cmp-label">{volatility}</span>
                      {formatRatio(r.volatility_1y)}
                    </td>
                    <td role="cell" className="cmp-year">
                      <span className="cmp-label" aria-hidden="true">{titles.range.short}</span>
                      <span className="cmp-range">
                        <span title={t.compare.metrics.low}>{formatEur(r.low_52w)}</span>
                        <span className="watch-range" aria-hidden="true">{at != null && <span style={{ left: `${at}%` }} />}</span>
                        <span title={t.compare.metrics.high}>{formatEur(r.high_52w)}</span>
                      </span>
                    </td>
                  </>
                )}
              </tr>
            )
          })}
          {pending.map((symbol) => (
            <tr key={symbol} role="row" aria-busy="true">
              {head(symbol, null)}
              <td role="cell" colSpan={6} className="muted cmp-wide">{t.compare.computing}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
