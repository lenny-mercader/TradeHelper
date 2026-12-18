import { useAuth } from '@clerk/react'
import { Link } from 'react-router'
import { api, type CalendarEvent } from '../api'
import { Status } from '../components/Status'
import { formatDate, formatLocal } from '../format'
import { useApi } from '../hooks/useApi'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useT } from '../i18n/context'

/** Pro mode: the next 90 days of rate decisions, earnings and dividends, the user's stocks first. */
export function CalendarPage() {
  const t = useT()
  const c = t.calendar
  useDocumentTitle(c.title)
  const { isSignedIn, userId } = useAuth()
  const events = useApi(isSignedIn ? `calendar-${userId}` : null, () => api.calendar())

  const days = new Map<string, CalendarEvent[]>()
  for (const e of events.data ?? []) days.set(e.date, [...(days.get(e.date) ?? []), e])

  return (
    <div className="calendar-page">
      <h1>{c.title}</h1>
      <p className="muted">{c.intro}</p>
      {!isSignedIn && <p className="muted">{t.profilePage.signIn}</p>}
      <Status loading={events.loading} error={events.error} loadingText={c.loading} />
      {events.data && events.data.length === 0 && <p className="muted">{c.none}</p>}
      {[...days].map(([date, list]) => (
        <section key={date} className="calendar-day">
          <h2>{formatDate(date)}</h2>
          <ul>
            {list.map((e) => (
              <li key={`${e.kind}-${e.symbol}`} className={e.mine ? 'mine' : undefined}>
                <span className={`calendar-kind ${e.kind}`}>{c.kind[e.kind]}</span>
                {e.symbol ? (
                  <>
                    <Link to={`/stock/${encodeURIComponent(e.symbol)}`}>{e.symbol}</Link>
                    <span className="muted">{e.name ?? ''}</span>
                  </>
                ) : (
                  <span className="muted">{e.kind === 'fed' || e.kind === 'ecb' ? c.rateDecision[e.kind] : ''}</span>
                )}
                {e.eps_estimate != null && (
                  <span className="muted small">
                    {c.eps(formatLocal(e.eps_estimate, e.currency))}
                  </span>
                )}
                {e.mine && <span className="calendar-mine small">{c.mine}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
