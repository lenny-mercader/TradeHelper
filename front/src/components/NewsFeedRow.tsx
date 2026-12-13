import { useEffect, useRef, useState } from 'react'
import type { NewsFeed } from '../api'
import { formatRelativeDate } from '../format'

type Props = {
  feed: NewsFeed
}

/** One RSS source as a full-width band: its name/logo, then its articles in a scrollable row. */
export function NewsFeedRow({ feed }: Props) {
  const rowRef = useRef<HTMLDivElement>(null)
  // Which way the row can still move: an arrow that would do nothing is shown disabled.
  const [edges, setEdges] = useState({ start: true, end: false })

  function updateEdges() {
    const row = rowRef.current
    if (!row) return
    setEdges({
      start: row.scrollLeft <= 1,
      end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 1,
    })
  }

  useEffect(() => {
    updateEdges()
    window.addEventListener('resize', updateEdges)
    return () => window.removeEventListener('resize', updateEdges)
  }, [feed.articles.length])

  // A mouse has no obvious way to scroll sideways: arrows move the row by most of its width.
  function scroll(direction: 1 | -1) {
    const row = rowRef.current
    if (row) row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: 'smooth' })
  }

  return (
    <section className="news-row" aria-labelledby={`news-${feed.id}`}>
      <div className="news-row-top">
        <h2 className="news-row-name" id={`news-${feed.id}`}>
          <a className="news-row-head" href={feed.site_url} target="_blank" rel="noreferrer">
            <img src={feed.logo_url} alt="" width={20} height={20} />
            <span>{feed.name}</span>
            <span className="sr-only"> (site de la source, nouvel onglet)</span>
          </a>
        </h2>
        {feed.articles.length > 0 && (
          <div className="news-row-arrows">
            <button
              type="button"
              className="icon-button"
              aria-label={`Articles précédents de ${feed.name}`}
              disabled={edges.start}
              onClick={() => scroll(-1)}
            >
              ‹
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`Articles suivants de ${feed.name}`}
              disabled={edges.end}
              onClick={() => scroll(1)}
            >
              ›
            </button>
          </div>
        )}
      </div>

      {feed.error && (
        <p className="muted news-row-error" title={feed.error}>
          Cette source ne répond pas pour l’instant. Ses articles reviendront au prochain
          rafraîchissement.
        </p>
      )}
      {!feed.error && feed.articles.length === 0 && (
        <p className="muted news-row-error">Aucun article pour l’instant.</p>
      )}

      {feed.articles.length > 0 && (
        <div className="news-row-articles" ref={rowRef} onScroll={updateEdges}>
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
              <span className="news-article-title" lang="en">
                {article.title}
              </span>
              <span className="sr-only"> (article en anglais, nouvel onglet)</span>
              {article.published_at && (
                <span className="muted news-article-date">
                  {formatRelativeDate(article.published_at)}
                </span>
              )}
            </a>
          ))}
        </div>
      )}
    </section>
  )
}
