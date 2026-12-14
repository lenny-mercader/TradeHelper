import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { CONTINENTS, CRYPTO_MARKET, countryLabel } from '../countryGroups'
import { useI18n } from '../i18n/context'
import { sectorLabel } from '../sectors'

export type MarketChoice = { kind: 'country' | 'sector'; value: string }

type Props = {
  value: MarketChoice
  onChange: (choice: MarketChoice) => void
  countries: string[]
  sectors: string[]
}

type Option = { value: string; label: string; group?: string }

/** The market shown on the heatmap: a country (split by sector) or a sector (split by country).
 *
 * A button opens a list with two tabs on top, "By country" and "By sector"; the field under them
 * filters the list (combobox pattern: arrows move, Enter picks, Escape closes). */
export function MarketPicker({ value, onChange, countries, sectors }: Props) {
  const { t, locale } = useI18n()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<MarketChoice['kind']>(value.kind)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  const options = useMemo<Option[]>(() => {
    if (tab === 'sector') {
      return sectors
        .map((s) => ({ value: s, label: sectorLabel(s) }))
        .sort((a, b) => a.label.localeCompare(b.label, locale))
    }
    const present = new Set(countries)
    const grouped = CONTINENTS.flatMap((c) =>
      c.countries
        .filter((name) => present.has(name))
        .map((name) => ({ value: name, label: countryLabel(name), group: t.continents[c.id] }))
        .sort((a, b) => a.label.localeCompare(b.label, locale)),
    )
    // Cryptocurrencies first, on their own: a market, not a country of any continent.
    const crypto = present.has(CRYPTO_MARKET)
      ? [{ value: CRYPTO_MARKET, label: countryLabel(CRYPTO_MARKET) }]
      : []
    const known = new Set([...grouped.map((o) => o.value), CRYPTO_MARKET])
    const others = countries
      .filter((c) => !known.has(c))
      .map((name) => ({ value: name, label: countryLabel(name), group: t.heatmap.otherCountries }))
      .sort((a, b) => a.label.localeCompare(b.label, locale))
    return [...crypto, ...grouped, ...others]
  }, [tab, countries, sectors, locale, t])

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(locale)
    if (!q) return options
    return options.filter(
      (o) => o.label.toLocaleLowerCase(locale).includes(q) || o.value.toLowerCase().includes(q),
    )
  }, [options, query, locale])

  // Opening (or switching tab) puts the current choice under the cursor.
  useEffect(() => {
    if (!open) return
    const current = filtered.findIndex((o) => tab === value.kind && o.value === value.value)
    setActive(current >= 0 ? current : 0)
    // Only when the list itself changes, not on every keystroke's re-filter.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab])

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    function onPointer(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [open])

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  function show() {
    setTab(value.kind)
    setQuery('')
    setOpen(true)
  }

  function close(returnFocus = true) {
    setOpen(false)
    if (returnFocus) buttonRef.current?.focus()
  }

  function pick(option: Option) {
    onChange({ kind: tab, value: option.value })
    close()
  }

  function switchTab(next: MarketChoice['kind']) {
    setTab(next)
    setQuery('')
    inputRef.current?.focus()
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Home' && e.ctrlKey) {
      setActive(0)
    } else if (e.key === 'End' && e.ctrlKey) {
      setActive(filtered.length - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const option = filtered[active]
      if (option) pick(option)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      const next = tab === 'country' ? 'sector' : 'country'
      setTab(next)
      setQuery('')
      document.getElementById(`${id}-tab-${next}`)?.focus()
    } else if (e.key === 'Escape') {
      close()
    }
  }

  const current =
    value.kind === 'country' ? countryLabel(value.value) : t.heatmap.sectorWorld(sectorLabel(value.value))
  const listId = `${id}-list`

  return (
    <div className="market-picker" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="market-picker-button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t.heatmap.pickerLabel(current)}
        onClick={() => (open ? close() : show())}
      >
        <span>{current}</span>
        <span aria-hidden="true" className="market-picker-caret">
          ▾
        </span>
      </button>

      {open && (
        <div className="market-picker-popup" role="dialog" aria-label={t.heatmap.pickerTitle}>
          <div className="market-picker-tabs" role="tablist" aria-label={t.heatmap.pickerTitle}>
            {(['country', 'sector'] as const).map((kind) => (
              <button
                key={kind}
                id={`${id}-tab-${kind}`}
                type="button"
                role="tab"
                aria-selected={tab === kind}
                aria-controls={`${id}-panel`}
                tabIndex={tab === kind ? 0 : -1}
                onClick={() => switchTab(kind)}
                onKeyDown={onTabKey}
              >
                {kind === 'country' ? t.heatmap.byCountryTab : t.heatmap.bySectorTab}
              </button>
            ))}
          </div>

          <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`}>
            <p className="muted market-picker-hint">
              {tab === 'country' ? t.heatmap.byCountryHint : t.heatmap.bySectorHint}
            </p>
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-label={tab === 'country' ? t.heatmap.filterCountries : t.heatmap.filterSectors}
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={filtered[active] ? `${id}-opt-${active}` : undefined}
              placeholder={t.heatmap.filterPlaceholder}
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={onKey}
            />
            <ul id={listId} ref={listRef} role="listbox" className="market-picker-list">
              {filtered.length === 0 && (
                <li className="muted market-picker-empty" role="presentation">
                  {t.heatmap.noMatch}
                </li>
              )}
              {filtered.map((option, i) => {
                const header = option.group && option.group !== filtered[i - 1]?.group
                const selected = tab === value.kind && option.value === value.value
                return (
                  <li key={option.value} role="presentation">
                    {header && (
                      <span className="market-picker-group" aria-hidden="true">
                        {option.group}
                      </span>
                    )}
                    <div
                      id={`${id}-opt-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={selected}
                      className={`market-picker-option${i === active ? ' is-active' : ''}`}
                      onPointerMove={() => setActive(i)}
                      onClick={() => pick(option)}
                    >
                      {option.label}
                      {selected && (
                        <span className="market-picker-check" aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}
