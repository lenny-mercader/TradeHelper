import { memo, useId } from 'react'

/** A decorative silhouette, sampled from the chart's period, excluding any older bars fetched on pan. */
function ridge(values: number[], start: number) {
  const length = values.length - start
  if (length < 2) return null
  // Average small groups to retain the contour even for several years of intraday data.
  const count = Math.min(41, length)
  const heights = Array.from({ length: count }, (_, i) => {
    const from = start + Math.floor((i * length) / count)
    const to = start + Math.floor(((i + 1) * length) / count)
    let sum = 0
    for (let j = from; j < to; j++) sum += values[j]
    return sum / (to - from)
  })
  const low = Math.min(...heights)
  const span = Math.max(...heights) - low
  if (!Number.isFinite(span) || span === 0) return null
  const points = heights.map((v, i) => {
    const x = Math.round((600 * i) / (count - 1))
    const y = Math.round(127 - ((v - low) / span) * 65)
    return `${x} ${y}`
  })
  return `M${points.join(' L')} V143 H0Z`
}

export const Estampe = memo(function Estampe({ values, start }: { values: number[]; start: number }) {
  const grain = useId()
  const path = ridge(values, start)
  // The host shows the static print while the history is loading or has no variation.
  if (!path) return null
  return (
    <svg viewBox="0 0 600 180" aria-hidden="true">
      <pattern id={grain} width="12" height="3" patternUnits="userSpaceOnUse">
        <path d="M0 1H12" stroke="#fffefa" opacity=".32" strokeWidth=".75" />
      </pattern>
      <rect width="600" height="180" fill="var(--bg)" />
      <use href="/estampe.svg#sky" />
      <path d={path} fill="#245787" />
      <path d={path} fill={`url(#${grain})`} />
      <use href="/estampe.svg#shore" />
    </svg>
  )
})
