import { describe, expect, it } from 'vitest'
import { lineView, panned, sameView, type View, zoomed } from './navigate'

// 1,000 bars; the chart opens on the last 100, with a margin of 2 bars.
const home: View = { from: 899.5, to: 1002 }
const width = (v: View) => v.to - v.from

describe('zoomed', () => {
  it('keeps the bar under the pointer in place', () => {
    const at = 0.3
    const next = zoomed(home, 0.5, at, home)
    expect(next.from + width(next) * at).toBeCloseTo(home.from + width(home) * at)
    expect(width(next)).toBeCloseTo(width(home) / 2)
  })

  it('stops at every bar on one side, at five on the other', () => {
    let view = home
    for (let i = 0; i < 40; i++) view = zoomed(view, 1.5, 0.5, home)
    expect(view).toEqual({ from: -0.5, to: 1002 })
    for (let i = 0; i < 60; i++) view = zoomed(view, 0.6, 0.5, home)
    expect(width(view)).toBeCloseTo(5)
  })

  it('never leaves the bars when zooming out near an edge', () => {
    const next = zoomed({ from: 0, to: 50 }, 3, 0.5, home)
    expect(next.from).toBe(-0.5)
    expect(width(next)).toBeCloseTo(150)
  })

  it('leaves charts shorter than five bars alone', () => {
    const tiny = { from: -0.5, to: 2.5 }
    expect(zoomed(tiny, 0.5, 0.5, tiny)).toEqual(tiny)
    expect(zoomed(tiny, 2, 0.5, tiny)).toEqual(tiny)
  })
})

describe('panned', () => {
  it('moves by a share of the screen and stops at both ends', () => {
    const back = panned(home, -0.5, home)
    expect(back.from).toBeCloseTo(home.from - width(home) / 2)
    expect(width(back)).toBeCloseTo(width(home))
    expect(panned(home, 1, home)).toEqual(home)
    expect(panned({ from: 10, to: 110 }, -3, home)).toEqual({ from: -0.5, to: 99.5 })
  })
})

it('tells the starting view from another one', () => {
  expect(sameView({ from: 899.7, to: 1001.8 }, home)).toBe(true)
  expect(sameView(panned(home, -0.05, home), home)).toBe(false)
})

describe('lineView', () => {
  // The library shows half a bar more on each side than the range.
  const margins = (v: View, start: number, length: number, px: number) => {
    const spacing = px / (width(v) + 1)
    return [(start - v.from + 0.5) * spacing, (v.to + 0.5 - (length - 1)) * spacing]
  }

  it('leaves no more than half a label on the sides, even for a few days', () => {
    for (const n of [3, 10, 40]) for (const m of margins(lineView(0, n, 480), 0, n, 480)) expect(m).toBeLessThan(16)
  })

  it('leaves one bar at most on long periods', () => {
    expect(lineView(900, 1000, 480)).toEqual({ from: 899.5, to: 999.5 })
  })

  it('stays valid with one or two points', () => {
    for (const n of [1, 2]) expect(width(lineView(0, n, 480))).toBeGreaterThanOrEqual(0)
  })

  it('is the furthest one can zoom out when it holds every point', () => {
    const few = lineView(0, 10, 480)
    expect(zoomed(few, 1.5, 0.5, few)).toEqual(few)
  })
})
