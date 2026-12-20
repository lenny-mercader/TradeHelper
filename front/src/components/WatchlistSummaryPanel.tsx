import { Link } from 'react-router'
import type { Quote } from '../api'
import { mostCommonDate } from '../format'
import { useT } from '../i18n/context'
import { splitGainersLosers } from '../movers'
import { MiniQuoteList } from './MiniQuoteList'
import { SessionInfo } from './SessionInfo'

type Props = {
  quotes: Quote[]
  onClose?: () => void
}

export function WatchlistSummaryPanel({ quotes, onClose }: Props) {
  const t = useT()
  const { gainers, losers } = splitGainersLosers(quotes)
  const favorites = quotes.filter((q) => q.favorite)
  // Stocks of several markets: the session most of them describe, the others say their own.
  const mainDate = mostCommonDate(quotes.map((q) => q.date))

  return (
    <aside className="watchlist-panel">
      <div className="panel-head">
        <h2>{t.watchSummary.title}</h2>
        <span>
          <Link to="/watchlist" className="panel-link">
            {t.watchSummary.seeAll}
          </Link>
          {onClose && (
            <>
              {' · '}
              <button type="button" className="link" onClick={onClose}>
                {t.news.hide}
              </button>
            </>
          )}
        </span>
      </div>
      {mainDate && (
        <p className="muted small panel-session">
          <SessionInfo date={mainDate} />
        </p>
      )}

      {quotes.length === 0 ? (
        <p className="muted">{t.watchSummary.empty}</p>
      ) : (
        <>
          <MiniQuoteList
            title={t.watchSummary.favorites}
            quotes={favorites}
            emptyText={t.watchSummary.favoritesEmpty}
            mainDate={mainDate}
          />
          <MiniQuoteList
            title={t.watchSummary.gainers}
            quotes={gainers}
            emptyText={t.watchSummary.gainersEmpty}
            mainDate={mainDate}
          />
          <MiniQuoteList
            title={t.watchSummary.losers}
            quotes={losers}
            emptyText={t.watchSummary.losersEmpty}
            mainDate={mainDate}
          />
        </>
      )}
    </aside>
  )
}
