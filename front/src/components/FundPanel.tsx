import { Link } from 'react-router'
import type { InstrumentProfile } from '../api'
import { exchangeLabel } from '../etfExchanges'
import { formatFractionPercent, formatRatio, formatVolume } from '../format'
import { useT } from '../i18n/context'
import { sectorLabel } from '../sectors'
import { Status } from './Status'

type Props = {
  profile: { data?: InstrumentProfile; error?: string; loading: boolean }
  /** Advanced mode: every line, the fund's description and its technical facts. */
  pro: boolean
}

/** Lines shown in simple mode; advanced mode shows them all. */
const SHORT = 5

/** What an ETF holds, instead of a company's results: its sectors and largest holdings. */
export function FundPanel({ profile, pro }: Props) {
  const t = useT()
  const p = profile.data
  const fund = p?.fund
  const rows = pro ? 11 : SHORT
  const facts: [string, string][] = []
  if (fund?.family) facts.push([t.etf.manager, fund.family.replace(/\s*-\s*ETF$/, '')])
  if (pro && p && fund) {
    if (fund.exchange) facts.push([t.etfCatalog.exchange, exchangeLabel(fund.exchange)])
    if (fund.category) facts.push([t.etf.category, fund.category])
    if (fund.stocks) facts.push([t.etf.stocks, formatFractionPercent(fund.stocks)])
    if (fund.bonds) facts.push([t.etf.bonds, formatFractionPercent(fund.bonds)])
    if (p.trailing_pe != null) facts.push([t.etf.pe, formatRatio(p.trailing_pe).replace(/\s?%/, '')])
    if (p.transactions_today != null) facts.push([t.profile.tradesToday, formatVolume(p.transactions_today)])
  }

  return (
    <section className="panel fund-panel">
      <h2>{t.etf.title}</h2>
      <Status loading={profile.loading} error={profile.error} />
      {fund && (
        <>
          {fund.sectors.length === 0 && fund.holdings.length === 0 && <p className="muted">{t.etf.unknown}</p>}
          <div className="fund-blocks">
            {fund.sectors.length > 0 && (
              <div>
                <h3 className="eyebrow">{t.etf.sectors}</h3>
                <Weights rows={fund.sectors.slice(0, rows).map((s) => ({ label: sectorLabel(s.sector), weight: s.weight }))} />
              </div>
            )}
            {fund.holdings.length > 0 && (
              <div>
                <h3 className="eyebrow">{t.etf.holdings}</h3>
                <Weights rows={fund.holdings.slice(0, rows).map((h) => ({ label: h.name, weight: h.weight, symbol: h.symbol }))} />
              </div>
            )}
          </div>
          {fund.sectors.length > 0 && fund.holdings.length === 0 && <p className="muted small">{t.etf.noHoldings}</p>}
          {facts.length > 0 && (
            <dl className="fund-facts">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="muted">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {pro && p?.summary && (
            <p className="profile-summary" lang="en">
              {p.summary}
            </p>
          )}
          <p className="muted profile-footnote">{t.etf.footnote}</p>
        </>
      )}
    </section>
  )
}

/** Weights as bars, relative to the largest one; holdings link to their own page. */
function Weights({ rows }: { rows: { label: string; weight: number; symbol?: string | null }[] }) {
  const largest = Math.max(...rows.map((r) => r.weight))
  return (
    <ul className="fund-weights">
      {rows.map((r) => (
        <li key={r.symbol ?? r.label}>
          <span className="fund-weight-label">
            {r.symbol ? <Link to={`/stock/${encodeURIComponent(r.symbol)}`}>{r.label}</Link> : r.label}
          </span>
          <span className="fund-weight-value">{formatFractionPercent(r.weight)}</span>
          <span className="fund-weight-bar" aria-hidden="true">
            <span style={{ width: `${(r.weight / largest) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  )
}
