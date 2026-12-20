import { afterEach, describe, expect, it } from 'vitest'
import { formatCompact, formatEur, formatPercent } from '../format'
import { countryLabel } from '../countryGroups'
import { sectorLabel } from '../sectors'
import { orderReason } from './errors'
import { applyLocale } from './locale'
import { MESSAGES } from './messages'
import { ruPlural } from './plural'

const nb = (s: string) => s.replace(/\s/g, ' ')

afterEach(() => applyLocale('fr'))

describe('ruPlural', () => {
  it('follows the Russian rules (1, 2-4, 5+, teens)', () => {
    const word = (n: number) => ruPlural(n, 'акция', 'акции', 'акций')
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map(word)).toEqual([
      'акция', 'акции', 'акций', 'акций', 'акций', 'акция', 'акции', 'акций', 'акций',
    ])
  })
})

describe('formatting follows the language', () => {
  it('puts a space before % only in French and Russian', () => {
    expect(nb(formatPercent(1.5))).toBe('+1,50 %')
    applyLocale('en')
    expect(formatPercent(1.5)).toBe('+1.50%')
    applyLocale('ru')
    expect(nb(formatPercent(1.5))).toBe('+1,50 %')
  })

  it('never shows a negative zero', () => {
    applyLocale('fr')
    expect(nb(formatPercent(-0.001))).toBe('0,00 %')
    expect(nb(formatPercent(-0.006))).toBe('-0,01 %')
  })

  it('uses each language’s own compact units outside French', () => {
    applyLocale('en')
    expect(formatCompact(4.67e12)).toBe('4.67T')
    expect(formatEur(1234.5)).toBe('€1,234.50')
    applyLocale('zh')
    expect(formatCompact(2.48e11)).toBe('2480亿')
  })
})

describe('data labels', () => {
  it('translates countries and sectors from the data’s English names', () => {
    expect(countryLabel('Germany')).toBe('Allemagne')
    expect(sectorLabel('Healthcare')).toBe('Santé')
    applyLocale('ru')
    expect(countryLabel('United States')).toBe('США')
    expect(sectorLabel('Energy')).toBe('Энергетика')
    applyLocale('es')
    expect(countryLabel('Hong Kong')).toBe('Hong Kong')
    expect(countryLabel('Atlantis')).toBe('Atlantis')
  })
})

describe('coded API errors', () => {
  it('words a rejected order in the current language, and keeps older plain reasons', () => {
    const reason = '{"code":"insufficient_funds_on","params":{"day":"2026-03-02","needed":1200.5,"available":800}}'
    expect(nb(orderReason(reason))).toMatch(/^Fonds insuffisants le .* : 1 200,50 € nécessaires, 800,00 € disponibles\.$/)
    applyLocale('en')
    expect(orderReason(reason)).toMatch(/^Insufficient funds on .*: €1,200.50 needed, €800.00 available\.$/)
    expect(orderReason('Ancienne raison en clair')).toBe('Ancienne raison en clair')
  })

  it('has a wording for every code in every language', () => {
    const codes = Object.keys(MESSAGES.fr.errors)
    for (const messages of Object.values(MESSAGES)) expect(Object.keys(messages.errors)).toEqual(codes)
  })
})
