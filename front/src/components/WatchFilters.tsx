import { useMemo } from 'react'
import { countryLabel } from '../countryGroups'
import { useT } from '../i18n/context'
import { sectorLabel } from '../sectors'
import { countFilters, type Filters, RANGE_FILTERS, type WatchRow } from '../watchTable'

type Props = {
  /** The whole list: only its own countries and sectors are offered. */
  rows: WatchRow[]
  filters: Filters
  onChange: (filters: Filters) => void
  onClear: () => void
}

/** The catalogue's filters, for the followed stocks. */
export function WatchFilters({ rows, filters: f, onChange, onClear }: Props) {
  const t = useT()
  const { countries, sectors } = useMemo(() => {
    const present = (id: 'country' | 'sector', label: (v: string) => string) =>
      [...new Set(rows.map((r) => r.values[id]))]
        .filter((v): v is string => typeof v === 'string')
        .sort((a, b) => label(a).localeCompare(label(b)))
    return { countries: present('country', countryLabel), sectors: present('sector', sectorLabel) }
  }, [rows])

  const number = (label: string, value: string | undefined, set: (v: string) => void, placeholder: string, name = label) => (
    <input
      type="number"
      inputMode="decimal"
      step="any"
      aria-label={name}
      placeholder={placeholder}
      value={value ?? ''}
      onChange={(e) => set(e.target.value)}
    />
  )

  return (
    <section className="panel watch-panel" aria-label={t.catalog.filters}>
      <div className="watch-filters-top">
        <div className="search">
          <input
            type="search"
            aria-label={t.catalog.filterLabel}
            placeholder={t.catalog.filterPlaceholder}
            value={f.q}
            onChange={(e) => onChange({ ...f, q: e.target.value })}
          />
        </div>
        <select aria-label={t.catalog.sector} value={f.sector} onChange={(e) => onChange({ ...f, sector: e.target.value })}>
          <option value="">{t.catalog.allSectors}</option>
          {[...new Set([...sectors, ...(f.sector ? [f.sector] : [])])].map((s) => (
            <option key={s} value={s}>
              {sectorLabel(s)}
            </option>
          ))}
        </select>
        <label>
          <input type="checkbox" checked={f.favorites} onChange={() => onChange({ ...f, favorites: !f.favorites })} />
          {t.watchTable.favoritesOnly}
        </label>
        {countries.length > 1 && (
          <div className="watch-countries" role="group" aria-label={t.catalog.country}>
            {countries.map((c) => (
              <label key={c}>
                <input
                  type="checkbox"
                  checked={f.countries.includes(c)}
                  onChange={() =>
                    onChange({ ...f, countries: f.countries.includes(c) ? f.countries.filter((x) => x !== c) : [...f.countries, c] })
                  }
                />
                {countryLabel(c)}
              </label>
            ))}
          </div>
        )}
        {countFilters(f) > 0 && (
          <button type="button" className="link" onClick={onClear}>
            {t.catalog.clearFilters}
          </button>
        )}
      </div>
      <div className="watch-ranges">
        {RANGE_FILTERS.map((id) => {
          const label = t.watchTable.ranges[id]
          return (
            <div key={id} className="screener-row">
              <span>{label}</span>
              {(['min', 'max'] as const).map((side) => {
                const words = side === 'min' ? t.catalog.screenMin : t.catalog.screenMax
                return (
                  <span key={side}>
                    {number(label, f[side][id], (v) => onChange({ ...f, [side]: { ...f[side], [id]: v } }), words, `${label} ${words}`)}
                  </span>
                )
              })}
            </div>
          )
        })}
        <div className="screener-row">
          <span>{t.catalog.screenFromHigh}</span>
          {number(t.catalog.screenFromHigh, f.nearHigh, (v) => onChange({ ...f, nearHigh: v }), t.catalog.screenFromHighHint)}
        </div>
        <div className="screener-row">
          <span>{t.catalog.screenRelVolume}</span>
          {number(t.catalog.screenRelVolume, f.minRelVolume, (v) => onChange({ ...f, minRelVolume: v }), t.catalog.screenRelVolumeHint)}
        </div>
      </div>
    </section>
  )
}
