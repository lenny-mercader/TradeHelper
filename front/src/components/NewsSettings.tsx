import { useState, type FormEvent } from 'react'
import { api, type NewsCatalog, type NewsPreferences, type NewsTheme, type Quote } from '../api'
import { useI18n } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import { SearchBox } from './SearchBox'

type Props = {
  catalog: NewsCatalog
  preferences: NewsPreferences
  /** Saves at once; rejects with a worded message when the server refuses. */
  onChange: (next: NewsPreferences) => Promise<void>
  /** Followed stocks, for the recommendations. */
  watchlist: Quote[]
  saving: boolean
}

function toggled<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item]
}

/** Themes, newspapers, stocks and added feeds of the signed-in user's news page. */
export function NewsSettings({ catalog, preferences, onChange, watchlist, saving }: Props) {
  const { t, locale } = useI18n()
  const [feedUrl, setFeedUrl] = useState('')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<{ part: 'stocks' | 'feeds'; message: string } | null>(null)
  const languageName = new Intl.DisplayNames([intlTag()], { type: 'language' })
  const themeList = (themes: NewsTheme[]) => themes.map((th) => t.news.themes[th]).join(', ')

  const subscribed = new Set(preferences.stocks.map((s) => s.symbol))
  const recommended = watchlist.filter((q) => !subscribed.has(q.symbol))

  async function change(next: NewsPreferences, part?: 'stocks' | 'feeds') {
    setError(null)
    try {
      await onChange(next)
    } catch (err) {
      if (part) setError({ part, message: err instanceof Error ? err.message : String(err) })
    }
  }

  function addStock(symbol: string, name: string | null) {
    if (subscribed.has(symbol)) return
    void change({ ...preferences, stocks: [...preferences.stocks, { symbol, name }] }, 'stocks')
  }

  async function addFeed(event: FormEvent) {
    event.preventDefault()
    const url = feedUrl.trim()
    if (!url) return
    setError(null)
    setChecking(true)
    try {
      const feed = await api.checkFeed(url)
      if (!preferences.feeds.some((f) => f.url === feed.url)) {
        await onChange({ ...preferences, feeds: [...preferences.feeds, feed] })
      }
      setFeedUrl('')
    } catch (err) {
      setError({ part: 'feeds', message: err instanceof Error ? err.message : String(err) })
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="news-settings">
      <p className="muted news-settings-status" role="status">
        {saving ? t.news.saving : t.news.savedNote}
      </p>

      <fieldset className="news-settings-part">
        <legend>{t.news.themesTitle}</legend>
        <p className="muted">{t.news.themesHint}</p>
        <div className="news-chips">
          {catalog.themes.map((theme) => (
            <button
              key={theme}
              type="button"
              className="news-chip"
              aria-pressed={preferences.themes.includes(theme)}
              onClick={() => void change({ ...preferences, themes: toggled(preferences.themes, theme) })}
            >
              {t.news.themes[theme]}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="news-settings-part">
        <legend>{t.news.sourcesTitle}</legend>
        <p className="muted">{t.news.sourcesHint}</p>
        <ul className="news-sources">
          {catalog.sources.map((source) => {
            const covers =
              preferences.themes.length === 0 ||
              source.themes.some((th) => preferences.themes.includes(th))
            return (
              <li key={source.id} className={covers ? undefined : 'is-off-theme'}>
                <label>
                  <input
                    type="checkbox"
                    checked={preferences.sources.includes(source.id)}
                    onChange={() =>
                      void change({ ...preferences, sources: toggled(preferences.sources, source.id) })
                    }
                  />
                  <img src={source.logo_url} alt="" width={16} height={16} />
                  <span className="news-source-name">{source.name}</span>
                  <span className="muted news-source-themes">
                    {t.news.sourceThemes(themeList(source.themes))}
                    {source.language !== locale && source.language !== 'en'
                      ? ` · ${t.news.sourceLanguage(languageName.of(source.language) ?? source.language)}`
                      : ''}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      </fieldset>

      <fieldset className="news-settings-part">
        <legend>{t.news.stocksTitle}</legend>
        <p className="muted">{t.news.stocksHint}</p>
        {preferences.stocks.length > 0 && (
          <ul className="news-chips news-subscribed">
            {preferences.stocks.map((stock) => (
              <li key={stock.symbol}>
                <span title={stock.name ?? undefined}>{stock.symbol}</span>
                <button
                  type="button"
                  className="link"
                  aria-label={t.news.remove(stock.name ?? stock.symbol)}
                  onClick={() =>
                    void change({
                      ...preferences,
                      stocks: preferences.stocks.filter((s) => s.symbol !== stock.symbol),
                    })
                  }
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <SearchBox placeholder={t.news.addStock} onSelect={(r) => addStock(r.symbol, r.name)} />
        {error?.part === 'stocks' && (
          <p className="status status-error" role="alert">
            {error.message}
          </p>
        )}
        {recommended.length > 0 && (
          <aside className="news-recommended" aria-labelledby="news-recommended-title">
            <h3 id="news-recommended-title">{t.news.recommended}</h3>
            <p className="muted">{t.news.recommendedHint}</p>
            <div className="news-chips">
              {recommended.map((q) => (
                <button
                  key={q.symbol}
                  type="button"
                  className="news-chip"
                  aria-label={t.news.addSymbol(q.name ?? q.symbol)}
                  title={q.name ?? undefined}
                  onClick={() => addStock(q.symbol, q.name)}
                >
                  + {q.symbol}
                </button>
              ))}
            </div>
          </aside>
        )}
      </fieldset>

      <fieldset className="news-settings-part">
        <legend>{t.news.feedsTitle}</legend>
        <p className="muted">{t.news.feedsHint}</p>
        {preferences.feeds.length > 0 && (
          <ul className="news-feeds">
            {preferences.feeds.map((feed) => (
              <li key={feed.url}>
                <span className="news-feed-name">{feed.name}</span>
                <span className="muted news-feed-url">{feed.url}</span>
                <button
                  type="button"
                  className="link"
                  aria-label={t.news.remove(feed.name)}
                  onClick={() =>
                    void change({
                      ...preferences,
                      feeds: preferences.feeds.filter((f) => f.url !== feed.url),
                    })
                  }
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <form className="news-feed-form" onSubmit={(e) => void addFeed(e)}>
          <label className="sr-only" htmlFor="news-feed-url">
            {t.news.feedUrl}
          </label>
          <input
            id="news-feed-url"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder={t.news.feedPlaceholder}
            value={feedUrl}
            onChange={(e) => setFeedUrl(e.target.value)}
            aria-invalid={error?.part === 'feeds' || undefined}
            aria-describedby={error?.part === 'feeds' ? 'news-feed-error' : undefined}
          />
          <button type="submit" disabled={checking || !feedUrl.trim()}>
            {checking ? t.news.checking : t.news.addFeed}
          </button>
        </form>
        {error?.part === 'feeds' && (
          <p className="status status-error" id="news-feed-error" role="alert">
            {error.message}
          </p>
        )}
      </fieldset>
    </div>
  )
}
