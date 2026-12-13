import { useMemo, useRef } from 'react'
import { Link } from 'react-router'
import { api, type HeatmapTile } from '../api'
import { formatCompactLocal, formatEur, formatPercent } from '../format'
import { useApi } from '../hooks/useApi'
import { useElementSize } from '../hooks/useElementSize'
import { sectorLabel } from '../sectors'
import { type Rect, squarify } from '../treemap'
import { Status } from './Status'

// Fixed, theme-independent colors: a heatmap is its own self-contained visual zone (like a
// market-data terminal), not themed chrome — white tile labels must stay legible either way.
// Both ends keep white labels above 4.5:1 (WCAG 1.4.3), and so does every blend towards NEUTRAL.
const UP = '#427a56'
const DOWN = '#b5503f'
const NEUTRAL = '#2e2b27'
// Daily moves beyond this magnitude get the full color; most daily moves are smaller.
const MAX_INTENSITY_PERCENT = 3
const LEGEND_STEPS = [-3, -2, -1, 0, 1, 2, 3]

const SECTOR_HEADER_PX = 18
const SECTOR_GAP_PX = 2

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a)
  const [br, bg, bb] = hexToRgb(b)
  const lerp = (x: number, y: number) => Math.round(x + (y - x) * t)
  return `rgb(${lerp(ar, br)}, ${lerp(ag, bg)}, ${lerp(ab, bb)})`
}

function tileColor(changePercent: number): string {
  const t = Math.min(Math.abs(changePercent) / MAX_INTENSITY_PERCENT, 1)
  return mix(NEUTRAL, changePercent >= 0 ? UP : DOWN, t)
}

type Tile = HeatmapTile & { value: number }
type Sector = { name: string; value: number; change: number; tiles: Tile[] }
type PlacedSector = Sector & Rect & { header: number; placed: (Tile & Rect)[] }

/** Two-level treemap: sectors sized by their total, then each sector's stocks inside it (px). */
function layout(tiles: Tile[], width: number, height: number): PlacedSector[] {
  const bySector = new Map<string, Tile[]>()
  for (const t of tiles) {
    const name = sectorLabel(t.sector)
    bySector.set(name, [...(bySector.get(name) ?? []), t])
  }
  const sectors: Sector[] = [...bySector.entries()]
    .map(([name, items]) => {
      const value = items.reduce((a, t) => a + t.value, 0)
      // Weighted by size: what the sector's big names did, like an index.
      const change = items.reduce((a, t) => a + t.change_percent * t.value, 0) / value
      return { name, value, change, tiles: [...items].sort((a, b) => b.value - a.value) }
    })
    .sort((a, b) => b.value - a.value)

  return squarify(sectors, { x: 0, y: 0, w: width, h: height }).map((s) => {
    // A name strip on sectors big enough to read it; tiny sectors keep all their area.
    const header = s.h > 48 && s.w > 70 ? SECTOR_HEADER_PX : 0
    const inner = {
      x: s.x + SECTOR_GAP_PX / 2,
      y: s.y + header + SECTOR_GAP_PX / 2,
      w: Math.max(s.w - SECTOR_GAP_PX, 0),
      h: Math.max(s.h - header - SECTOR_GAP_PX, 0),
    }
    return { ...s, header, placed: squarify(s.tiles, inner) }
  })
}

type Props = { limit?: number }

/** The largest US stocks of the last session, grouped by sector, sized by market cap. */
export function HeatmapPanel({ limit = 150 }: Props) {
  const heat = useApi(`heatmap:${limit}`, () => api.heatmap(limit))
  const gridRef = useRef<HTMLDivElement>(null)
  const { width, height } = useElementSize(gridRef)

  const byCap = heat.data?.size_basis === 'market_cap'
  const sectors = useMemo(() => {
    if (!heat.data || !width || !height) return []
    const tiles = heat.data.tiles
      .map((t) => ({ ...t, value: (byCap ? t.market_cap : t.dollar_volume) ?? 0 }))
      .filter((t) => t.value > 0)
    return layout(tiles, width, height)
  }, [heat.data, byCap, width, height])

  return (
    <section className="panel heatmap-panel">
      <div className="heatmap-head">
        <div>
          <h2>Carte du marché</h2>
          <p className="muted small">
            {byCap
              ? `Les ${heat.data?.tiles.length ?? ''} plus grosses capitalisations, par secteur. Taille : capitalisation · couleur : variation du jour. Cliquez sur une case pour ouvrir l’action.`
              : 'Taille : montant échangé dans la séance (capitalisations pas encore chargées) · couleur : variation du jour'}
          </p>
        </div>
        <div className="heatmap-legend" aria-label="Échelle des couleurs">
          {LEGEND_STEPS.map((p) => (
            <span key={p} style={{ background: tileColor(p) }}>
              {p > 0 ? `+${p}` : p} %
            </span>
          ))}
        </div>
      </div>
      <Status loading={heat.loading} error={heat.error} />

      {/* 150 links: keyboard users can jump over them (each stock is also in the search). */}
      <a className="skip-inline" href="#apres-carte">
        Passer la carte du marché
      </a>
      <div ref={gridRef} className="heatmap-grid">
        {sectors.map((s) => (
          <div
            key={s.name}
            className="heatmap-sector"
            style={{ left: s.x, top: s.y, width: s.w, height: s.h }}
            title={`${s.name} : ${formatPercent(s.change)} (moyenne pondérée)`}
          >
            {s.header > 0 && (
              <div className="heatmap-sector-name" style={{ height: s.header }}>
                <span>{s.name}</span>
                <span className="heatmap-sector-change">{formatPercent(s.change)}</span>
              </div>
            )}
          </div>
        ))}
        {sectors.flatMap((s) =>
          s.placed.map((t) => {
            const font = Math.max(12, Math.min(22, Math.sqrt(t.w * t.h) / 5.5))
            // Labels only where they fit at 12 px or more; the tooltip names every tile.
            const showSymbol = t.w >= t.symbol.length * font * 0.7 + 6 && t.h >= font * 1.4
            const showChange = showSymbol && t.h >= font * 2.8 && t.w >= 7 * Math.max(12, font * 0.8) * 0.62
            return (
              <Link
                key={t.symbol}
                to={`/stock/${encodeURIComponent(t.symbol)}`}
                className="heatmap-tile"
                style={{
                  left: t.x,
                  top: t.y,
                  width: t.w,
                  height: t.h,
                  background: tileColor(t.change_percent),
                  fontSize: font,
                }}
                title={[
                  `${t.symbol} — ${t.name ?? ''}`,
                  `${sectorLabel(t.sector)} · ${formatPercent(t.change_percent)}`,
                  `Cours : ${formatEur(t.close)}`,
                  t.market_cap != null ? `Capitalisation : ${formatCompactLocal(t.market_cap, 'USD')}` : '',
                ]
                  .filter(Boolean)
                  .join('\n')}
              >
                {showSymbol && <span className="heatmap-symbol">{t.symbol}</span>}
                {showChange && <span className="heatmap-change">{formatPercent(t.change_percent)}</span>}
              </Link>
            )
          }),
        )}
      </div>
    </section>
  )
}
