import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { Quote } from '../api'
import { formatPercent } from '../format'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { AccountPicker } from './AccountPicker'
import { CompareBar } from './CompareBar'
import { QuoteTable } from './QuoteTable'
import { SiteNav } from './SiteNav'

vi.mock('../hooks/useMediaQuery', () => ({ useMediaQuery: vi.fn(() => false) }))

const noAction = () => {}
const bar = (symbols: string[]) => renderToStaticMarkup(
  <MemoryRouter>
    <CompareBar symbols={symbols} onChange={noAction} colorOf={() => 'gold'} changes={{ 'RMS.PA': 1.24 }} onPoint={noAction} />
  </MemoryRouter>,
)

describe('comparison controls', () => {
  it('groups the search and three starting sets together, without showing a clear button', () => {
    const empty = bar([])
    expect(empty).toContain('role="combobox"')
    expect(empty.match(/<button/g)).toHaveLength(3)
    expect(empty).toContain('LVMH · Hermès · Kering')
    expect(empty).not.toContain('Vider')
  })

  it('keeps the symbol, return and removal action together even at the limit', () => {
    const full = bar(['RMS.PA', 'MC.PA', 'AAPL', 'MSFT', 'NVDA', 'TM'])
    expect(full).toContain('href="/stock/RMS.PA"')
    expect(full).toContain(formatPercent(1.24))
    expect(full).toContain('Retirer RMS.PA de la comparaison')
    expect(full).not.toContain('role="combobox"')
  })
})

const quote = (symbol: string, date: string): Quote => ({
  symbol, date, close: 122, close_local: 122, currency: 'EUR', name: symbol, exchange: null,
  change_percent: 1.5, volume: null, favorite: false, followed: true,
})
const table = (date: string) => renderToStaticMarkup(
  <MemoryRouter>
    <QuoteTable
      quotes={[quote('MC.PA', '2026-03-30'), quote('RMS.PA', date)]}
      sort={{ by: 'change', order: 'desc' }} onSort={noAction}
      favoriteCount={0} onRemove={noAction} onToggleFavorite={noAction}
    />
  </MemoryRouter>,
)

describe('watchlist sessions', () => {
  it('uses a single caption outside the sortable headers when the dates agree', () => {
    const html = table('2026-03-30')
    expect(html).toMatch(/<caption[^>]*>.*2026-03-30.*<\/caption><thead>/)
    expect(html.match(/<time /g)).toHaveLength(1)
  })

  it('shows each date with its stock and exposes both price sorts on a phone', () => {
    vi.mocked(useMediaQuery).mockReturnValueOnce(true)
    const html = table('2026-03-31')
    expect(html).not.toContain('<caption')
    expect(html.match(/<time /g)).toHaveLength(2)
    expect(html).toMatch(/<th aria-sort="descending"><button[^>]*>Cours.*?<\/button><button[^>]*>Variation/)
  })
})

it('keeps the primary links before the extra menu, with the current page and count available', () => {
  vi.mocked(useMediaQuery).mockReturnValueOnce(true)
  const nav = renderToStaticMarkup(<MemoryRouter initialEntries={['/compare']}><SiteNav pro count={3} /></MemoryRouter>)
  expect(nav.indexOf('/portfolio')).toBeLessThan(nav.indexOf('aria-controls="extra-sections"'))
  expect(nav).toContain('id="extra-sections" hidden')
  expect(nav).toContain('aria-current="page"')
  expect(nav).toContain('class="nav-count">3')
  expect(nav).toContain('href="/calendar"')
})

it('keeps the active account and all alternatives in one native control on a phone', () => {
  vi.mocked(useMediaQuery).mockReturnValueOnce(true)
  const html = renderToStaticMarkup(<AccountPicker label="Compte" current={12} onChoose={noAction} accounts={[
    { id: null, name: 'Tous' }, { id: 12, name: 'Un portefeuille au nom très long', kind: 'CTO' },
  ]} />)
  expect(html).toContain('<select')
  expect(html).toContain('value="">Tous')
  expect(html).toContain('value="12" selected="">Un portefeuille au nom très long · CTO')
})
