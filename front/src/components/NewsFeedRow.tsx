import { useRef } from 'react'
import type { NewsFeed } from '../api'
import { formatRelativeDate } from '../format'

type Props = {
  feed: NewsFeed
}

/** One RSS source as a full-width band: its name/logo, then its articles in a scrollable row. */
export function NewsFeedRow({ feed }: Props) {
  const rowRef = useRef<HTMLDivElement>(null)

  // A mouse has no obvious way to scroll sideways: arrows move the row by most of its width.
  function scroll(direction: 1 | -1) {
    const row = rowRef.current
    if (row) row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: 'smooth' })
  }

  return (
    <div className="news-row">
      <div className="news-row-top">
        <a className="news-row-head" href={feed.site_url} target="_blank" rel="noreferrer">
          <img src={feed.logo_url} alt="" width={20} height={20} />
          <span>{feed.name}</span>
        </a>
        {feed.articles.length > 0 && (
          <div className="news-row-arrows">
            <button type="button" className="icon-button" aria-label="Articles précédents" onClick={() => scroll(-1)}>
              ‹
            </button>
            <button type="button" className="icon-button" aria-label="Articles suivants" onClick={() => scroll(1)}>
              ›
            </button>
          </div>
        )}
      </div>

      {feed.error && <p className="error news-row-error">{feed.error}</p>}
      {!feed.error && feed.articles.length === 0 && (
        <p className="muted news-row-error">Aucun article pour l'instant.</p>
      )}

      {feed.articles.length > 0 && (
        <div className="news-row-articles" ref={rowRef}>
          {feed.articles.map((article) => (
            <a
              key={article.url}
              className="news-article"
              href={article.url}
              target="_blank"
              rel="noreferrer"
            >
              <img
                src={article.image_url ?? feed.logo_url}
                className={article.image_url ? undefined : 'is-logo'}
                alt=""
                loading="lazy"
              />
              <span className="news-article-title">{article.title}</span>
              {article.published_at && (
                <span className="muted news-article-date">
                  {formatRelativeDate(article.published_at)}
                </span>
              )}
            </a>
          ))}
        </div>
      )}
    </div>
  )
}
