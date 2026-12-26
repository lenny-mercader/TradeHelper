import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'
import type { CompareRow } from '../api'
import { best, yearPosition } from '../compareSheet'
import { formatEur, formatPercent, formatRatio, trendClass } from '../format'
import { useT } from '../i18n/context'
import { Hint } from './Hint'

type Props = { rows: CompareRow[]; colorOf: (symbol: string) => string; onPoint: (symbol: string | null) => void }

const PERFS = ['perf_1m', 'perf_1y', 'perf_5y'] as const

/** Simple mode: one line per stock, the few figures that tell them apart. */
export function CompareTable({ rows, colorOf, onPoint }: Props) {
  const t = useT()
  const titles = t.watchTable.columns
  const tops = PERFS.map((id) => best(rows.map((r) => r[id])))
  const hinted = (id: string, label: ReactNode) => (t.compare.hints[id] ? <Hint text={t.compare.hints[id]!}>{label}</Hint> : label)
  return (
    <div className="table-wrap cmp-table-wrap">
      <table className="data cmp-table">
        <caption className="sr-only">{t.compare.caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="left">{t.quoteTable.stock}</th>
            <th scope="col">{hinted('close', titles.price.short)}</th>
            {PERFS.map((id) => (
              <th key={id} scope="col">{titles[id].short}</th>
            ))}
            <th scope="col">{hinted('volatility', titles.volatility.short)}</th>
            <th scope="col" className="cmp-year">{titles.range.short}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const at = yearPosition(r)
            return (
              <tr key={r.symbol} onMouseEnter={() => onPoint(r.symbol)} onMouseLeave={() => onPoint(null)}>
                <th scope="row" className="left" style={{ '--own': colorOf(r.symbol) } as CSSProperties}>
                  <Link to={`/stock/${encodeURIComponent(r.symbol)}`}>
                    <span className="cmp-name">{r.name ?? r.symbol}</span>
                    <span className="muted">{r.symbol}</span>
                  </Link>
                </th>
                {r.error ? (
                  <td colSpan={6} className="muted" title={r.error}>{t.compare.unavailable}</td>
                ) : (
                  <>
                    <td>{formatEur(r.close)}</td>
                    {PERFS.map((id, i) => {
                      const top = tops[i] !== null && r[id] === tops[i]
                      return (
                        <td key={id} className={trendClass(r[id])}>
                          <span className={top ? 'cmp-best' : undefined}>{formatPercent(r[id])}</span>
                          {top && <span className="sr-only">{t.compare.best}</span>}
                        </td>
                      )
                    })}
                    <td>{formatRatio(r.volatility_1y)}</td>
                    <td className="cmp-year">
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
        </tbody>
      </table>
    </div>
  )
}
