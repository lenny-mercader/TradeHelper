import { describe, expect, it } from 'vitest'
import { type Drawing, transposeDrawing } from './drawings'

const DAY1 = 1_700_000_000
const DAY2 = DAY1 + 86_400

describe('transposeDrawing', () => {
  // Source stock: 100 on day 1, 200 on day 2. Target stock: 10 on day 1, 40 on day 2.
  const source = (t: number) => (t === DAY1 ? 100 : 200)
  const target = (t: number) => (t === DAY1 ? 10 : 40)

  it('keeps dates and each point at the same % from the close of that date', () => {
    const trend: Drawing = {
      id: 'a',
      group: 'a',
      tool: 'trend',
      points: [
        { time: DAY1, price: 110 }, // +10 % above the source close
        { time: DAY2, price: 180 }, // -10 % below it
      ],
    }
    const copy = transposeDrawing(trend, source, target, 'b')
    expect(copy?.id).toBe('b')
    expect(copy?.group).toBe('a') // erased together with the original
    expect(copy?.points.map((p) => p.time)).toEqual([DAY1, DAY2])
    expect(copy?.points.map((p) => Number(p.price.toFixed(6)))).toEqual([11, 36])
  })

  it('keeps the text of a label', () => {
    const label: Drawing = { id: 'a', tool: 'text', points: [{ time: DAY1, price: 100 }], text: 'Support' }
    expect(transposeDrawing(label, source, target, 'b')).toMatchObject({ text: 'Support', points: [{ price: 10 }] })
  })

  it('gives up when a stock has no price to compare', () => {
    const line: Drawing = { id: 'a', tool: 'hline', points: [{ time: DAY1, price: 100 }] }
    expect(transposeDrawing(line, source, () => null, 'b')).toBeNull()
    expect(transposeDrawing(line, () => 0, target, 'b')).toBeNull()
  })
})
