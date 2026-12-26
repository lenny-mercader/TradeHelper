import { describe, expect, it } from 'vitest'
import { panned, sameView, type View, zoomed } from './navigate'

// 1,000 bars; the chart opens on the last 100, with a margin of 2 bars.
const LENGTH = 1000
const home: View = { from: 899.5, to: 1002 }
const width = (v: View) => v.to - v.from

describe('zoomed', () => {
  it('keeps the bar under the pointer in place', () => {
    const at = 0.3
    const next = zoomed(home, 0.5, at, LENGTH, home)
    expect(next.from + width(next) * at).toBeCloseTo(home.from + width(home) * at)
    expect(width(next)).toBeCloseTo(width(home) / 2)
  })

  it('stops at every bar on one side, at five on the other', () => {
    let view = home
    for (let i = 0; i < 40; i++) view = zoomed(view, 1.5, 0.5, LENGTH, home)
    expect(view).toEqual({ from: -0.5, to: 1002 })
    for (let i = 0; i < 60; i++) view = zoomed(view, 0.6, 0.5, LENGTH, home)
    expect(width(view)).toBeCloseTo(5)
  })

  it('never leaves the bars when zooming out near an edge', () => {
    const next = zoomed({ from: 0, to: 50 }, 3, 0.5, LENGTH, home)
    expect(next.from).toBe(-0.5)
    expect(width(next)).toBeCloseTo(150)
  })

  it('leaves charts shorter than five bars alone', () => {
    const tiny = { from: -0.5, to: 2.5 }
    expect(zoomed(tiny, 0.5, 0.5, 3, tiny)).toEqual(tiny)
    expect(zoomed(tiny, 2, 0.5, 3, tiny)).toEqual(tiny)
  })
})

describe('panned', () => {
  it('moves by a share of the screen and stops at both ends', () => {
    const back = panned(home, -0.5, LENGTH, home)
    expect(back.from).toBeCloseTo(home.from - width(home) / 2)
    expect(width(back)).toBeCloseTo(width(home))
    expect(panned(home, 1, LENGTH, home)).toEqual(home)
    expect(panned({ from: 10, to: 110 }, -3, LENGTH, home)).toEqual({ from: -0.5, to: 99.5 })
  })
})

it('tells the starting view from another one', () => {
  expect(sameView({ from: 899.7, to: 1001.8 }, home)).toBe(true)
  expect(sameView(panned(home, -0.05, LENGTH, home), home)).toBe(false)
})
