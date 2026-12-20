import { expect, it } from 'vitest'
import { toCsv } from './csv'

it('uses commas in English and semicolons with decimal commas in French', () => {
  expect(toCsv([['a', 1.5, null]], 'en-US')).toBe('a,1.5,')
  expect(toCsv([['a', 1.5], ['b', 2]], 'fr-FR')).toBe('a;1,5\r\nb;2')
})

it('quotes cells that hold a separator or a quote', () => {
  expect(toCsv([['x;y', 'say "hi"']], 'fr-FR')).toBe('"x;y";"say ""hi"""')
})
