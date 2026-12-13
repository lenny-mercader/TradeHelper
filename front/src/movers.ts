import type { Quote } from './api'

const TOP_N = 5

/**
 * Top 5 gainers / top 5 losers from the signed-in user's watchlist: rises on one side, falls on
 * the other, so a falling stock never shows as a "gainer" however short the list. Unchanged
 * stocks (0 %) appear in neither.
 */
export function splitGainersLosers(quotes: Quote[]) {
  const withChange = quotes.filter((q) => q.change_percent != null)
  const gainers = withChange
    .filter((q) => (q.change_percent as number) > 0)
    .sort((a, b) => (b.change_percent as number) - (a.change_percent as number))
    .slice(0, TOP_N)
  const losers = withChange
    .filter((q) => (q.change_percent as number) < 0)
    .sort((a, b) => (a.change_percent as number) - (b.change_percent as number))
    .slice(0, TOP_N)
  return { gainers, losers }
}
