import { Link } from 'react-router'
import { api } from '../api'
import { countryLabel } from '../countryGroups'
import { formatCompactLocal, formatPercent, trendClass } from '../format'
import { useApi } from '../hooks/useApi'
import { useT } from '../i18n/context'
import { compareUrl } from '../hooks/useCompareList'
import { catalogUrl, stockUrl } from '../links'
import { sectorLabel } from '../sectors'
import { CompareToggle, FollowToggle, QuickActionsLegend } from './QuickActions'

const SHOWN = 6

type Props = {
  symbol: string
  sector: string | null
  country: string | null
}

/**
 * The largest stocks of the same sector, preferring the same country, with one click to open,
 * follow or compare each: the way on from a stock page.
 */
export function SimilarStocks({ symbol, sector, country }: Props) {
  const t = useT()
  // Same country first (more comparable), the whole sector if that leaves too few.
  const local = useApi(sector ? `similar:${sector}:${country ?? ''}` : null, () =>
    api.catalog({ sector: sector ?? undefined, countries: country ? [country] : [], sort: 'market_cap', order: 'desc', page: 1 }),
  )
  const needWorld = local.data !== undefined && local.data.rows.filter((r) => r.symbol !== symbol).length < 3
  const world = useApi(needWorld && sector ? `similar:${sector}` : null, () =>
    api.catalog({ sector: sector ?? undefined, sort: 'market_cap', order: 'desc', page: 1 }),
  )
  if (!sector) return null

  const source = needWorld ? world.data : local.data
  const rows = (source?.rows ?? []).filter((r) => r.symbol !== symbol).slice(0, SHOWN)
  if (rows.length === 0) return null
  const scope = needWorld || !country ? t.similar.world : countryLabel(country)

  return (
    <section className="panel similar">
      <div className="panel-head">
        <div>
          <span className="eyebrow">{t.similar.sameSector(scope)}</span>
          <h2>{sectorLabel(sector)}</h2>
        </div>
        <div className="similar-links">
          <Link className="panel-link" to={compareUrl([symbol, ...rows.slice(0, 4).map((r) => r.symbol)])}>
            {t.similar.compareTop}
          </Link>
          <Link className="panel-link" to={catalogUrl({ sector, country: needWorld ? null : country })}>
            {t.similar.wholeSector}
          </Link>
        </div>
      </div>
      <ul className="similar-list">
        <li className="similar-head" aria-hidden="true">
          <span>{t.similar.colStock}</span>
          <span>{t.similar.colChange}</span>
          <span>{t.similar.colCap}</span>
          <span />
        </li>
        {rows.map((r) => (
          <li key={r.symbol}>
            <Link to={stockUrl(r.symbol)} className="similar-name">
              <strong>{r.symbol}</strong>
              <span className="muted" title={r.name ?? undefined}>{r.name ?? ''}</span>
            </Link>
            <span className={trendClass(r.change_percent)}>{formatPercent(r.change_percent)}</span>
            <span className="muted small">{formatCompactLocal(r.market_cap, 'EUR')}</span>
            <span className="row-actions">
              <FollowToggle symbol={r.symbol} />
              <CompareToggle symbol={r.symbol} />
            </span>
          </li>
        ))}
      </ul>
      <p className="similar-legend">
        <QuickActionsLegend />
      </p>
    </section>
  )
}
