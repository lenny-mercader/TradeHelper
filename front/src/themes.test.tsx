import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import initialPage from '../index.html?raw'
import { Estampe } from './components/Estampe'
import { setTheme, storedTheme, THEMES } from './hooks/useSettings'
import { MESSAGES } from './i18n/messages'

afterEach(() => vi.unstubAllGlobals())

describe('site themes', () => {
  it('uses the same default at first paint, with no choice, or with an obsolete preference', () => {
    expect(initialPage).toContain('data-theme="night"')
    vi.stubGlobal('localStorage', { getItem: () => null })
    expect(storedTheme()).toBe('night')
    vi.stubGlobal('localStorage', { getItem: () => 'unknown' })
    expect(storedTheme()).toBe('night')
  })

  it('keeps old preferences and applies each choice immediately', () => {
    const saved = new Map<string, string>([['theme', 'plain']])
    vi.stubGlobal('localStorage', { getItem: saved.get.bind(saved), setItem: saved.set.bind(saved) })
    vi.stubGlobal('document', { documentElement: { dataset: {} } })
    expect(storedTheme()).toBe('plain')
    for (const id of THEMES) {
      setTheme(id)
      expect(document.documentElement.dataset.theme).toBe(id)
      expect(saved.get('theme')).toBe(id)
      expect(storedTheme()).toBe(id)
    }
  })

  it('has a label for every card in every language', () => {
    for (const messages of Object.values(MESSAGES)) {
      expect(Object.keys(messages.profilePage.themes).sort()).toEqual([...THEMES].sort())
    }
    expect(MESSAGES.fr.profilePage.themes.plain).toBe('Ébène')
    expect(MESSAGES.fr.profilePage.themes.dark).toBe('Burgundy')
  })
})

describe('Estampe', () => {
  const print = (values: number[], start = 0) => renderToStaticMarkup(<Estampe values={values} start={start} />)

  it('draws the selected period, ignoring older prices fetched when panning', () => {
    const visible = print([10, 15, 20])
    expect(visible).toContain('estampe.svg#sky')
    expect(print([100, 10, 15, 20], 1)).toBe(visible)
    expect(print([20, 15, 10])).not.toBe(visible)
  })

  it('keeps the static illustration for missing, flat or invalid data', () => {
    for (const values of [[], [10], [10, 10], [4, NaN]]) expect(print(values)).toBe('')
  })
})
