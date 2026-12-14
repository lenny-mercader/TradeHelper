import { Link } from 'react-router'
import type { Quote } from '../api'
import { useT } from '../i18n/context'
import { splitGainersLosers } from '../movers'
import { MiniQuoteList } from './MiniQuoteList'

type Props = {
  quotes: Quote[]
}

export function WatchlistSummaryPanel({ quotes }: Props) {
  const t = useT()
  const { gainers, losers } = splitGainersLosers(quotes)
  const favorites = quotes.filter((q) => q.favorite)

  return (
    <aside className="watchlist-panel">
      <div className="panel-head">
        <h2>{t.watchSummary.title}</h2>
        <Link to="/watchlist" className="panel-link">
          {t.watchSummary.seeAll}
        </Link>
      </div>

      {quotes.length === 0 ? (
        <p className="muted">{t.watchSummary.empty}</p>
      ) : (
        <>
          <MiniQuoteList
            title={t.watchSummary.favorites}
            quotes={favorites}
            emptyText={t.watchSummary.favoritesEmpty}
          />
          <MiniQuoteList title={t.watchSummary.gainers} quotes={gainers} emptyText={t.watchSummary.gainersEmpty} />
          <MiniQuoteList title={t.watchSummary.losers} quotes={losers} emptyText={t.watchSummary.losersEmpty} />
        </>
      )}
    </aside>
  )
}
