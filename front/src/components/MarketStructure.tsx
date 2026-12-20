import { marketStructure } from '../api'
import { formatDate, formatNumber, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import { sectorLabel } from '../sectors'
import { Status } from './Status'

const PERIODS = ['1w', '1m', '3m'] as const

/** One decimal, signed, no % sign (the heading has it): the column is narrow. */
const pct = (n: number | null) =>
  n == null
    ? '—'
    : `${n > 0 ? '+' : ''}${n.toLocaleString(intlTag(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`

/** How broad the last session's move was, and which sectors lead over 1 week to 3 months. */
export function MarketStructure() {
  const t = useT()
  const data = useApi('market-structure', marketStructure)
  const d = data.data
  const total = d ? d.breadth.advancing + d.breadth.declining + d.breadth.unchanged : 0
  const upShare = d && total ? (d.breadth.advancing / total) * 100 : 0
  const downShare = d && total ? (d.breadth.declining / total) * 100 : 0

  return (
    <section className="panel market-structure">
      <h2>{t.structure.title}</h2>
      <Status loading={data.loading} error={data.error} />
      {d && (
        <>
          <p className="muted small">
            {t.structure.breadthIntro}
            {d.breadth.date && <> · {t.session.closeOf(formatDate(d.breadth.date))}</>}
          </p>
          <div className="breadth-bar" role="img" aria-label={t.structure.breadthLabel(d.breadth.advancing, d.breadth.declining)}>
            <span className="breadth-up" style={{ width: `${upShare}%` }} />
            <span className="breadth-down" style={{ width: `${downShare}%` }} />
          </div>
          <p className="breadth-counts">
            <span className="up">{t.structure.advancing(formatNumber(d.breadth.advancing))}</span>
            <span className="down">{t.structure.declining(formatNumber(d.breadth.declining))}</span>
            <span className="muted">{t.structure.unchanged(formatNumber(d.breadth.unchanged))}</span>
          </p>

          <h3>{t.structure.rotation}</h3>
          <div className="table-wrap">
            <table className="data compact-table">
              <thead>
                <tr>
                  <th className="left">{t.structure.sector}</th>
                  {PERIODS.map((p) => (
                    <th key={p}>{t.structure.periods[p]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.sectors.map((s) => (
                  <tr key={s.etf}>
                    <td className="left" title={s.etf}>
                      {sectorLabel(s.sector)}
                    </td>
                    {PERIODS.map((p) => (
                      <td key={p} className={trendClass(s.changes[p])}>
                        {pct(s.changes[p])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">{t.structure.rotationNote}</p>
        </>
      )}
    </section>
  )
}
