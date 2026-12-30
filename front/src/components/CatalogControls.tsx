import type { ReactNode } from 'react'
import { formatEur, formatPercent, trendClass } from '../format'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useT } from '../i18n/context'

type IntroProps = { copy: { title: string; eyebrow: string; intro: string }; children?: ReactNode }

/** Leave the scope of each catalogue available without pushing the first prices off a phone. */
export function CatalogIntro({ copy, children }: IntroProps) {
  const phone = useMediaQuery('(max-width: 767px)')
  return (
    <header className="page-intro catalog-intro">
      {phone ? (
        <>
          <h1>{copy.title}</h1>
          <details>
            <summary>{copy.eyebrow}</summary>
            <p className="muted">{copy.intro}</p>
          </details>
        </>
      ) : (
        <>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.title}</h1>
          <p className="muted">{copy.intro}</p>
        </>
      )}
      {children}
    </header>
  )
}

type FilterProps = { label: string; count: number; open: boolean; toggle: () => void }

export function CatalogFiltersButton({ label, count, open, toggle }: FilterProps) {
  const t = useT().catalog
  const description = label + (count ? t.activeFilters(count) : '')
  return (
    <button
      type="button"
      className="secondary filters-toggle"
      aria-expanded={open}
      aria-controls="filtres-detail"
      title={description}
      onClick={toggle}
    >
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M1 6h4m4 0h10M1 14h10m4 0h4" />
        <circle cx="7" cy="6" r="2" /><circle cx="13" cy="14" r="2" />
      </svg>
      {t.filters}
      {count > 0 && <span aria-hidden="true">{count}</span>}
      <span className="sr-only"> · {description}</span>
    </button>
  )
}

type QuoteProps = {
  stacked: boolean
  price: number | null
  change: number | null
  local?: string
  date?: string | null
}

/** On narrow screens the variation cell carries the price and its session too. */
export function CatalogQuote({ stacked, price, change, local, date }: QuoteProps) {
  const t = useT().catalog
  const value = (
    <>
      {formatEur(price)}
      {date && <span className="row-date muted">{date}</span>}
    </>
  )
  return (
    <>
      {!stacked && <td title={local}>{value}</td>}
      <td className={trendClass(change)}>
        {stacked && (
          <span className="catalog-price" title={local}>
            <span className="sr-only">{t.colPrice} </span>
            {value}
          </span>
        )}
        {formatPercent(change)}
      </td>
    </>
  )
}
