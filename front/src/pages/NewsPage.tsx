import { useAuth, useClerk } from '@clerk/react'
import { useRef, useState } from 'react'
import { api, type NewsPreferences, type PersonalNews } from '../api'
import { NewsFeedRow } from '../components/NewsFeedRow'
import { NewsSection } from '../components/NewsSection'
import { NewsSettings } from '../components/NewsSettings'
import { Status } from '../components/Status'
import { useApi } from '../hooks/useApi'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useT } from '../i18n/context'

const LIMIT = 15

/** Visitors: the 5 default sources. Signed in: their own themes, newspapers, stocks and feeds. */
export function NewsPage() {
  const t = useT()
  const { isLoaded, isSignedIn } = useAuth()
  useDocumentTitle(t.news.title)
  return (
    <>
      <header className="page-intro">
        <span className="eyebrow">{t.news.eyebrow}</span>
        <h1>{t.news.title}</h1>
        <p className="muted">{t.news.intro}</p>
      </header>
      {isLoaded && isSignedIn ? <MyNews /> : <VisitorNews ready={isLoaded} />}
    </>
  )
}

function VisitorNews({ ready }: { ready: boolean }) {
  const t = useT()
  const clerk = useClerk()
  return (
    <>
      {ready && (
        <p className="news-sign-in">
          <button type="button" className="link" onClick={() => clerk.openSignIn()}>
            {t.news.signInHint}
          </button>
        </p>
      )}
      <NewsSection limit={LIMIT} />
    </>
  )
}

function MyNews() {
  const t = useT()
  const { userId } = useAuth()
  const [version, setVersion] = useState(0)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  // What the user just chose, shown at once while the server saves and the feed reloads.
  const [draft, setDraft] = useState<NewsPreferences | null>(null)
  // Each save gets a number: an older answer arriving late never overwrites a newer choice.
  const lastSave = useRef(0)

  const news = useApi<PersonalNews>(`my-news:${userId}:${version}`, () => api.myNews(LIMIT), {
    keepPrevious: true,
  })
  const catalog = useApi(open ? 'news-catalog' : null, api.newsCatalog)
  const watchlist = useApi(open ? `watchlist:${userId}` : null, api.watchlist)

  const preferences = draft ?? news.data?.preferences

  async function change(next: NewsPreferences) {
    const previous = draft
    const id = ++lastSave.current
    setDraft(next)
    setSaving(true)
    try {
      const saved = await api.saveNewsPreferences(next)
      if (id === lastSave.current) {
        setDraft(saved)
        setVersion((v) => v + 1)
      }
    } catch (err) {
      if (id === lastSave.current) setDraft(previous)
      throw err
    } finally {
      if (id === lastSave.current) setSaving(false)
    }
  }

  const feeds = news.data?.feeds ?? []
  const chosenSources = preferences?.sources ?? []
  const themes = preferences?.themes ?? []
  // Newspapers ticked that have nothing on the chosen themes: said once, not silently dropped.
  const offTheme =
    catalog.data && themes.length > 0
      ? catalog.data.sources.filter(
          (s) => chosenSources.includes(s.id) && !s.themes.some((th) => themes.includes(th)),
        )
      : []

  return (
    <>
      <div className="news-toolbar">
        <p className="muted">
          {news.data?.personalised ? t.news.personalisedNote : t.news.defaultNote}
        </p>
        <button
          type="button"
          className="secondary"
          aria-expanded={open}
          aria-controls="news-settings"
          onClick={() => setOpen((o) => !o)}
        >
          {open ? t.news.closeSettings : t.news.customise}
        </button>
      </div>

      {open && (
        <section id="news-settings" className="panel" aria-labelledby="news-settings-title">
          <h2 id="news-settings-title" className="news-settings-title">
            {t.news.settingsTitle}
          </h2>
          <Status loading={catalog.loading} error={catalog.error} />
          {catalog.data && preferences && (
            <NewsSettings
              catalog={catalog.data}
              preferences={preferences}
              onChange={change}
              watchlist={watchlist.data ?? []}
              saving={saving}
            />
          )}
        </section>
      )}

      <section className="news-section" aria-busy={news.loading || undefined}>
        <Status loading={news.loading && !news.data} error={news.error} />
        {offTheme.length > 0 && (
          <p className="muted">{t.news.noMatch(offTheme.map((s) => s.name).join(', '))}</p>
        )}
        {news.data && feeds.length === 0 && <p className="muted">{t.news.empty}</p>}
        {feeds.map((feed) => (
          <NewsFeedRow key={feed.id} feed={feed} />
        ))}
      </section>
    </>
  )
}
