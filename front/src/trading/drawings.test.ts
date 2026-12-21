import { describe, expect, it } from 'vitest'
import { type Drawing, type Fraction, type Point, pointsOf, transposeDrawing } from './drawings'

/**
 * Two fake charts with different scales, mapping their plot area linearly:
 * - source: 1000 s across the width from t=0, prices 100 (bottom) to 200 (top)
 * - target: 10 000 s across from t=50 000, prices 10 (bottom) to 12 (top)
 */
const source = {
  toFraction: (p: Point): Fraction => ({ fx: p.time / 1000, fy: (200 - p.price) / 100 }),
}
const target = {
  fromFraction: ({ fx, fy }: Fraction): Point => ({ time: 50_000 + fx * 10_000, price: 12 - fy * 2 }),
}

describe('transposeDrawing', () => {
  it('puts each point at the same place on screen, in the target chart\x27s own scale', () => {
    const trend: Drawing = {
      id: 'a',
      group: 'a',
      tool: 'trend',
      points: [
        { time: 200, price: 170 }, // 20 % from the left, 30 % from the top
        { time: 900, price: 110 }, // 90 % from the left, 90 % from the top
      ],
    }
    const copy = transposeDrawing(trend, source.toFraction, target.fromFraction, 'b')
    expect(copy?.id).toBe('b')
    expect(copy?.group).toBe('a') // erased together with the original
    expect(copy?.points.map((p) => ({ time: p.time, price: Number(p.price.toFixed(6)) }))).toEqual([
      { time: 52_000, price: 11.4 },
      { time: 59_000, price: 10.2 },
    ])
  })

  it('keeps the text of a label', () => {
    const label: Drawing = { id: 'a', tool: 'text', points: [{ time: 500, price: 150 }], text: 'Support' }
    expect(transposeDrawing(label, source.toFraction, target.fromFraction, 'b')).toMatchObject({
      text: 'Support',
      points: [{ time: 55_000, price: 11 }],
    })
  })

  it('gives up when a point can\x27t be placed on either chart', () => {
    const line: Drawing = { id: 'a', tool: 'hline', points: [{ time: 500, price: 150 }] }
    expect(transposeDrawing(line, () => null, target.fromFraction, 'b')).toBeNull()
    expect(transposeDrawing(line, source.toFraction, () => null, 'b')).toBeNull()
  })
})

describe('pointsOf', () => {
  it('counts the clicks that place each tool', () => {
    expect(pointsOf('hline')).toBe(1)
    expect(pointsOf('vline')).toBe(1)
    expect(pointsOf('measure')).toBe(2)
    expect(pointsOf('ray')).toBe(2)
    expect(pointsOf('channel')).toBe(3)
  })
})
