import { type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Position } from '../api'
import { formatDate, formatEur, formatLocal, formatPercent, formatQuantity, formatRatio, formatWhen, trendClass } from '../format'
import { displayCurrency } from '../hooks/useCurrency'
import { useT } from '../i18n/context'
import { CompareToggle } from './QuickActions'
import { Term } from './Term'

/* The parts the portfolio and the simulator share: same page, one with real money. */

/** A titled part of the page; folded (simple mode), one line with its headline figure. */
export function Section({
  title,
  note,
  action,
  folded,
  startOpen,
  children,
}: {
  title: string
  note?: ReactNode
  action?: ReactNode
  folded: boolean
  /** Folded, but unfolded at first: something in it waits for the user. */
  startOpen?: boolean
  children: ReactNode
}) {
  if (folded) {
    return (
      <details className="book-fold" open={startOpen}>
        <summary>
          <h2>{title}</h2>
          {note && <span className="muted small">{note}</span>}
        </summary>
        <div className="book-fold-body">
          {children}
          {action}
        </div>
      </details>
    )
  }
  return (
    <section className="book-section">
      <div className="book-section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Key figures on one row, cells of equal width (`cells` of them: no hole on the last line). */
export function Figures({ cells, className = '', children }: { cells: number; className?: string; children: ReactNode }) {
  return (
    <div className={`stats book-stats ${className}`} style={{ '--cells': cells } as CSSProperties}>
      {children}
    </div>
  )
}

/** Positions: every column in pro mode; the company, its value and its gain in simple mode. */
export function Positions({
  positions,
  pro,
  empty,
  action,
  live,
  under,
}: {
  positions: Position[]
  pro: boolean
  /** Said when there is none. */
  empty: string
  action?: ReactNode
  /** Marks the prices of the day (delayed) among the daily closes. */
  live?: boolean
  /** A line under a position's name. */
  under?: (p: Position) => ReactNode
}) {
  const t = useT()
  return (
    <section className="book-section">
      <div className="book-section-head">
        <h2>{t.real.positions}</h2>
        {action}
      </div>
      {positions.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <div className="table-wrap">
          <table className="data book-positions">
            <thead>
              <tr>
                <th className="left">{t.portfolio.colStock}</th>
                {pro && <th className="hide-mobile">{t.portfolio.colQuantity}</th>}
                {pro && (
                  <th className="hide-mobile">
                    <Term id="costBasis">{t.portfolio.colCost}</Term>
                  </th>
                )}
                {pro && <th className="hide-mobile">{t.portfolio.colLast}</th>}
                <th>{t.portfolio.colValue}</th>
                <th className="book-nowrap">
                  <Term id="pnl">{t.portfolio.colPnl}</Term>
                </th>
                {pro && (
                  <th className="hide-mobile">
                    <Term id="weight">{t.portfolio.colWeight}</Term>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {positions.map((p) => (
                <tr key={p.symbol}>
                  <td className="left">
                    <div className="book-stock">
                      <CompareToggle symbol={p.symbol} />
                      <div>
                        {/* Simple mode: the company first, its code below. */}
                        <Link className="book-stock-name" to={`/stock/${encodeURIComponent(p.symbol)}`}>
                          {pro ? p.symbol : (p.name ?? p.symbol)}
                        </Link>
                        {p.name && <div className="muted small book-stock-name">{pro ? p.name : p.symbol}</div>}
                        {under?.(p)}
                      </div>
                    </div>
                  </td>
                  {pro && <td className="hide-mobile">{formatQuantity(p.quantity)}</td>}
                  {pro && <td className="hide-mobile">{formatEur(p.average_cost)}</td>}
                  {pro && (
                    <td
                      className="hide-mobile"
                      title={live && p.live_as_of ? t.portfolio.priceAt(formatWhen(p.live_as_of)) : formatDate(p.date)}
                    >
                      {live && p.live_as_of && <span className="live-dot" aria-hidden="true" />}
                      {formatEur(p.close)}
                      {p.currency !== displayCurrency().currency && <div className="muted small">{formatLocal(p.close_local, p.currency)}</div>}
                    </td>
                  )}
                  <td>
                    {formatEur(p.value)}
                    {/* Without the detailed columns: how many, at which price. */}
                    <div className={`muted small${pro ? ' mobile-only' : ''}`}>
                      {formatQuantity(p.quantity)} × {formatEur(p.close)}
                    </div>
                  </td>
                  <td className={trendClass(p.pnl)}>
                    {formatEur(p.pnl)}
                    <div className="small">{formatPercent(p.pnl_percent)}</div>
                  </td>
                  {pro && (
                    <td className="hide-mobile">
                      {formatRatio(p.weight)}
                      <span className="book-weight" aria-hidden="true">
                        <span style={{ width: `${Math.min(100, Math.max(0, p.weight ?? 0))}%` }} />
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
