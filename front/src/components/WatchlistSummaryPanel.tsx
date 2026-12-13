import { Link } from 'react-router'
import type { Quote } from '../api'
import { splitGainersLosers } from '../movers'
import { MiniQuoteList } from './MiniQuoteList'

type Props = {
  quotes: Quote[]
}

export function WatchlistSummaryPanel({ quotes }: Props) {
  const { gainers, losers } = splitGainersLosers(quotes)
  const favorites = quotes.filter((q) => q.favorite)

  return (
    <aside className="watchlist-panel">
      <div className="panel-head">
        <h2>Ma liste</h2>
        <Link to="/watchlist" className="panel-link">
          Tout voir →
        </Link>
      </div>

      {quotes.length === 0 ? (
        <p className="muted">
          Aucune action suivie pour l’instant. Ouvrez une action et cliquez sur « Suivre ».
        </p>
      ) : (
        <>
          <MiniQuoteList
            title="Favoris"
            quotes={favorites}
            emptyText="Aucun favori. Cochez l’étoile d’une action dans « Ma liste »."
          />
          <MiniQuoteList title="Top 5 gagnantes" quotes={gainers} emptyText="Aucune action en hausse." />
          <MiniQuoteList title="Top 5 perdantes" quotes={losers} emptyText="Aucune action en baisse." />
        </>
      )}
    </aside>
  )
}
