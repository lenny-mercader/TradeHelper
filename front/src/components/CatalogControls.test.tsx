import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { formatEur, formatPercent } from '../format'
import { CatalogFiltersButton, CatalogQuote } from './CatalogControls'
import { NewsFeedRow } from './NewsFeedRow'

describe('catalogue layouts', () => {
  it.each([true, false])('keeps the session and both figures exactly once (stacked = %s)', (stacked) => {
    const markup = renderToStaticMarkup(
      <table><tbody><tr>
        <CatalogQuote stacked={stacked} price={123.5} change={-1.42} date="28 déc." />
      </tr></tbody></table>,
    )
    expect(markup.match(/<td/g)).toHaveLength(stacked ? 1 : 2)
    for (const value of [formatEur(123.5), formatPercent(-1.42), '28 déc.']) {
      expect(markup.split(value)).toHaveLength(2)
    }
  })

  it('exposes the active filter count and the state of the drawer', () => {
    const html = renderToStaticMarkup(
      <CatalogFiltersButton open count={2} toggle={() => {}} label="Masquer les bourses" />,
    )
    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain('Masquer les bourses (2 actifs)')
  })
})

it('keeps a single publisher logo and shows the available article photo', () => {
  const html = renderToStaticMarkup(<NewsFeedRow feed={{
    name: 'Press', id: 'press', language: 'en', kind: 'source', error: null,
    site_url: '/press', logo_url: '/logo.svg',
    articles: [
      { title: 'First', url: '/one', image_url: null, published_at: null },
      { title: 'Second', url: '/two', image_url: '/photo.jpg', published_at: null },
    ],
  }} />)
  expect(html.match(/<img /g)).toHaveLength(2)
  expect(html).toContain('src="/photo.jpg"')
  expect(html).toContain('First')
})
