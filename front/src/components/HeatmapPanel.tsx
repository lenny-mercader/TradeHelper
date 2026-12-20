import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api, type HeatmapTile } from '../api'
import { countryLabel } from '../countryGroups'
import { formatCompactLocal, formatEur, formatPercent } from '../format'
import { useApi } from '../hooks/useApi'
import { useElementSize } from '../hooks/useElementSize'
import { useI18n } from '../i18n/context'
import { sectorLabel } from '../sectors'
import { type Rect, squarify } from '../treemap'
import { MarketPicker, type MarketChoice } from './MarketPicker'
import { SessionInfo } from './SessionInfo'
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

/** Two-level treemap: groups (sectors, or countries) sized by their total, then each group's
 * stocks inside it (px). */
function layout(
  tiles: Tile[],
  width: number,
  height: number,
  groupOf: (tile: Tile) => string,
): PlacedSector[] {
  const bySector = new Map<string, Tile[]>()
  for (const t of tiles) {
    const name = groupOf(t)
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

const DEFAULT_CHOICE: MarketChoice = { kind: 'country', value: 'United States' }
const CHOICE_KEY = 'tradehelper:heatmap'

/** The last market picked on this browser (the US market the first time). */
function storedChoice(): MarketChoice {
  try {
    const raw = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? 'null') as MarketChoice | null
    if (raw && (raw.kind === 'country' || raw.kind === 'sector') && typeof raw.value === 'string') {
      return raw
    }
  } catch {
    // unreadable: back to the default
  }
  return DEFAULT_CHOICE
}

/** The largest stocks of the last session in one country (grouped by sector) or in one sector
 * worldwide (grouped by country), sized by market cap. The US market by default. */
export function HeatmapPanel({ limit = 150 }: Props) {
  const { t, locale } = useI18n()
  const [choice, setChoice] = useState(storedChoice)
  const facets = useApi('catalog-facets', api.catalogFacets)
  const heat = useApi(
    `heatmap:${limit}:${choice.kind}:${choice.value}`,
    () => api.heatmap(limit, choice),
    { keepPrevious: true },
  )
  const gridRef = useRef<HTMLDivElement>(null)
  // Full screen: the panel covers the window (works on phones too, unlike the Fullscreen API).
  const [full, setFull] = useState(false)
  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false)
    document.addEventListener('keydown', onKey)
    document.body.classList.add('no-scroll')
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.classList.remove('no-scroll')
    }
  }, [full])
  const { width, height } = useElementSize(gridRef)

  function choose(next: MarketChoice) {
    setChoice(next)
    try {
      localStorage.setItem(CHOICE_KEY, JSON.stringify(next))
    } catch {
      // private mode: the choice lasts for this visit only
    }
  }

  const byCap = heat.data?.size_basis === 'market_cap'
  const byCountry = heat.data?.group_by === 'country'
  const oneBlock = heat.data?.group_by === 'none'
  const capCurrency = heat.data?.cap_currency ?? 'USD'
  const groupOf = (tile: HeatmapTile) =>
    oneBlock || byCountry ? countryLabel(tile.country ?? '') || sectorLabel(null) : sectorLabel(tile.sector)
  const sectors = useMemo(() => {
    if (!heat.data || !width || !height) return []
    const tiles = heat.data.tiles
      .map((t) => ({ ...t, value: (byCap ? t.market_cap : t.dollar_volume) ?? 0 }))
      .filter((t) => t.value > 0)
    return layout(tiles, width, height, groupOf)
    // locale: group names are translated inside layout().
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [heat.data, byCap, byCountry, oneBlock, width, height, locale])
  const count = heat.data?.tiles.length ?? 0

  return (
    <section className={`panel heatmap-panel${full ? ' heatmap-full' : ''}`}>
      <div className="heatmap-head">
        <div>
          <div className="heatmap-title-row">
            <h2>{t.heatmap.title}</h2>
            <MarketPicker
              value={choice}
              onChange={choose}
              countries={facets.data?.countries ?? [DEFAULT_CHOICE.value]}
              sectors={facets.data?.sectors ?? []}
            />
          </div>
          <p className="muted small">
            {!byCap
              ? t.heatmap.byTurnover
              : oneBlock
                ? t.heatmap.byCrypto(count)
                : byCountry
                  ? t.heatmap.bySector(count)
                  : t.heatmap.byCap(count)}
          </p>
          {heat.data?.date && (
            <p className="muted small">
              <SessionInfo market={choice.kind === 'country' ? choice.value : null} date={heat.data.date} />
            </p>
          )}
        </div>
        <button
          type="button"
          className="secondary heatmap-full-toggle"
          aria-pressed={full}
          onClick={() => setFull((f) => !f)}
        >
          {full ? t.heatmap.exitFullScreen : t.heatmap.fullScreen}
        </button>
        <div className="heatmap-legend" aria-label={t.heatmap.legend}>
          {LEGEND_STEPS.map((p) => (
            <span key={p} style={{ background: tileColor(p) }}>
              {p > 0 ? `+${p}` : p} %
            </span>
          ))}
        </div>
      </div>
      <Status loading={heat.loading && !heat.data} error={heat.error} />
      {heat.data && count === 0 && <p className="muted">{t.heatmap.empty}</p>}

      {/* 150 links: keyboard users can jump over them (each stock is also in the search). */}
      <a className="skip-inline" href="#apres-carte">
        {t.heatmap.skip}
      </a>
      <div ref={gridRef} className="heatmap-grid">
        {sectors.map((s) => (
          <div
            key={s.name}
            className="heatmap-sector"
            style={{ left: s.x, top: s.y, width: s.w, height: s.h }}
            title={t.heatmap.sectorAverage(s.name, formatPercent(s.change))}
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
          s.placed.map((tile) => {
            const font = Math.max(12, Math.min(22, Math.sqrt(tile.w * tile.h) / 5.5))
            // Labels only where they fit at 12 px or more; the tooltip names every tile.
            // Coins read BTC, not BTC-USD (nor HYPE32196-USD, Yahoo's name for a ticker shared by two coins).
            const label = oneBlock ? tile.symbol.replace(/\d*-USD$/, '') : tile.symbol
            const showSymbol = tile.w >= label.length * font * 0.7 + 6 && tile.h >= font * 1.4
            const showChange = showSymbol && tile.h >= font * 2.8 && tile.w >= 7 * Math.max(12, font * 0.8) * 0.62
            return (
              <Link
                key={tile.symbol}
                to={`/stock/${encodeURIComponent(tile.symbol)}`}
                className="heatmap-tile"
                style={{
                  left: tile.x,
                  top: tile.y,
                  width: tile.w,
                  height: tile.h,
                  background: tileColor(tile.change_percent),
                  fontSize: font,
                }}
                title={[
                  `${tile.symbol} — ${tile.name ?? ''}`,
                  oneBlock
                    ? formatPercent(tile.change_percent)
                    : `${byCountry ? `${countryLabel(tile.country ?? '')} · ${sectorLabel(tile.sector)}` : sectorLabel(tile.sector)} · ${formatPercent(tile.change_percent)}`,
                  t.heatmap.price(formatEur(tile.close)),
                  tile.market_cap != null ? t.heatmap.cap(formatCompactLocal(tile.market_cap, capCurrency)) : '',
                ]
                  .filter(Boolean)
                  .join('\n')}
              >
                {showSymbol && <span className="heatmap-symbol">{label}</span>}
                {showChange && <span className="heatmap-change">{formatPercent(tile.change_percent)}</span>}
              </Link>
            )
          }),
        )}
      </div>
    </section>
  )
}
