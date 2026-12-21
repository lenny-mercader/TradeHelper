import { useState } from 'react'
import { Link } from 'react-router'
import type { InstrumentProfile } from '../api'
import {
  formatCompactLocal,
  formatDate,
  formatFractionPercent,
  formatLocal,
  formatRatio,
  formatVolume,
} from '../format'
import { countryLabel } from '../countryGroups'
import { useT } from '../i18n/context'
import { intlTag } from '../i18n/locale'
import { catalogUrl } from '../links'
import { sectorLabel } from '../sectors'
import { type TermId } from '../i18n/glossary'
import { Hint } from './Hint'
import { Term } from './Term'
import { Status } from './Status'

const TABS = ['profile', 'valuation', 'analysts', 'dividend', 'market'] as const
type Tab = (typeof TABS)[number]

const DASH = '—'

/** Conventional VIX bands (CBOE rule of thumb): under 12, 20, 30, 40, and above. */
const VIX_CEILINGS = [12, 20, 30, 40]

/** Decimals in the site's language ("28,8" / "28.8"), as everywhere else on the site. */
const decimal = (v: number | null | undefined, digits: number) =>
  v == null ? DASH : v.toLocaleString(intlTag(), { minimumFractionDigits: digits, maximumFractionDigits: digits })

type FieldProps = { label: string; value: string; hint?: string; term?: TermId; to?: string; lang?: string }

function Field({ label, value, hint, term, to, lang }: FieldProps) {
  const t = useT()
  return (
    <div className="profile-field">
      <span className="eyebrow">
        {term ? <Term id={term}>{label}</Term> : hint ? <Hint text={hint}>{label}</Hint> : label}
      </span>
      <strong lang={lang}>{to ? <Link to={to} title={t.profile.seeInCatalog}>{value}</Link> : value}</strong>
    </div>
  )
}

function ProfileTab({ p }: { p: InstrumentProfile }) {
  const t = useT()
  const [expanded, setExpanded] = useState(false)
  const long = (p.summary?.length ?? 0) > 420
  return (
    <>
      {p.summary && (
        <div className="profile-summary-wrap">
          {t.profile.summaryNote && <p className="muted small profile-summary-note">{t.profile.summaryNote}</p>}
          <p className={`profile-summary${long && !expanded ? ' clamped' : ''}`} lang="en">
            {p.summary}
          </p>
          {long && (
            <button type="button" className="link read-more" onClick={() => setExpanded((e) => !e)}>
              {expanded ? t.profile.readLess : t.profile.readMore}
            </button>
          )}
        </div>
      )}
      <div className="profile-grid">
        <Field label={t.profile.sector} value={p.sector ? sectorLabel(p.sector) : DASH} to={p.sector ? catalogUrl({ sector: p.sector }) : undefined} />
        <Field label={t.profile.industry} value={p.industry ?? DASH} lang={p.industry ? 'en' : undefined} />
        <Field label={t.profile.country} value={p.country ? countryLabel(p.country) : DASH} to={p.country ? catalogUrl({ country: p.country }) : undefined} />
        <Field label={t.profile.employees} value={p.employees != null ? formatVolume(p.employees) : DASH} />
        {p.website && (
          <div className="profile-field">
            <span className="eyebrow">{t.profile.website}</span>
            <a href={p.website} target="_blank" rel="noreferrer">
              {p.website.replace(/^https?:\/\//, '')}
              <span aria-hidden="true"> ↗</span>
              <span className="sr-only">{t.profile.newTab}</span>
            </a>
          </div>
        )}
      </div>
    </>
  )
}

function ValuationTab({ p, currency }: { p: InstrumentProfile; currency: string | null }) {
  const t = useT()
  return (
    <>
      <div className="profile-grid">
        <Field label={t.profile.marketCap} value={formatCompactLocal(p.market_cap, currency)} term="marketCap" />
        <Field label={t.profile.enterpriseValue} value={formatCompactLocal(p.enterprise_value, currency)} term="enterpriseValue" />
        <Field label={t.profile.pe} value={decimal(p.trailing_pe, 1)} term="pe" />
        <Field label={t.profile.forwardPe} value={decimal(p.forward_pe, 1)} term="forwardPe" />
        <Field label={t.profile.priceToBook} value={decimal(p.price_to_book, 2)} term="priceToBook" />
        <Field label={t.profile.eps} value={formatLocal(p.eps, currency)} term="eps" />
        <Field label={t.profile.margin} value={formatFractionPercent(p.profit_margin)} term="margin" />
        <Field label={t.profile.roe} value={formatFractionPercent(p.return_on_equity)} term="roe" />
        <Field label={t.profile.debt} value={formatRatio(p.debt_to_equity)} term="debtToEquity" />
      </div>
      <AsOf lines={[p.price_date && t.profile.pricedAt(formatDate(p.price_date)), p.fundamentals_date && t.profile.fundamentalsOf(formatDate(p.fundamentals_date))]} />
    </>
  )
}

/** Which session and which day the figures above date from. */
function AsOf({ lines }: { lines: (string | null | false)[] }) {
  const shown = lines.filter(Boolean)
  return shown.length ? <p className="muted small profile-asof">{shown.join(' ')}</p> : null
}

function AnalystsTab({ p, currency }: { p: InstrumentProfile; currency: string | null }) {
  const t = useT()
  if (p.analyst_count == null) {
    return <p className="muted">{t.profile.noAnalyst}</p>
  }
  return (
    <>
      <div className="profile-grid">
        <Field
          label={t.profile.recommendationLabel}
          value={p.recommendation ? (t.profile.recommendation[p.recommendation] ?? p.recommendation) : DASH}
        />
        <Field label={t.profile.target} value={formatLocal(p.target_mean_price, currency)} />
        <Field label={t.profile.analystCount} value={String(p.analyst_count)} />
      </div>
      <AsOf lines={[p.fundamentals_date && t.profile.fundamentalsOf(formatDate(p.fundamentals_date))]} />
    </>
  )
}

function DividendTab({ p, currency }: { p: InstrumentProfile; currency: string | null }) {
  const t = useT()
  return (
    <>
      <div className="profile-grid">
        <Field label={t.profile.dividendYield} value={formatRatio(p.dividend_yield)} term="dividendYield" />
        <Field label={t.profile.high52} value={formatLocal(p.week52_high, currency)} term="range52" />
        <Field label={t.profile.low52} value={formatLocal(p.week52_low, currency)} term="range52" />
        <Field label={t.profile.avgVolume} value={formatVolume(p.average_volume)} term="volume" />
      </div>
      <AsOf lines={[p.price_date && t.profile.rangeTo(formatDate(p.price_date))]} />
    </>
  )
}

function MarketTab({ p }: { p: InstrumentProfile }) {
  const t = useT()
  const band = p.vix ? VIX_CEILINGS.findIndex((c) => p.vix!.value < c) : -1
  return (
    <div className="profile-grid">
      <Field
        label={t.profile.tradesToday}
        value={p.is_us ? (p.transactions_today != null ? formatVolume(p.transactions_today) : DASH) : t.profile.notAvailable}
      />
      <Field label={t.profile.vix} value={decimal(p.vix?.value, 1)} term="vix" />
      {p.vix && <Field label={t.profile.vixLevel} value={t.profile.vixBands[band === -1 ? VIX_CEILINGS.length : band]} />}
    </div>
  )
}

/**
 * Advanced mode: every tab at once, as titled blocks of one grid (valuation, analysts, dividend,
 * market, then the company profile across the whole width).
 */
export function ProfileSections({ profile, currency }: Props) {
  const t = useT()
  return (
    <section className="panel profile-sections" aria-label={t.profile.tabsLabel}>
      <h2>{t.profile.fundamentals}</h2>
      <Status loading={profile.loading} error={profile.error} />
      {profile.data && (
        <>
          <div className="profile-sections-grid">
            <div className="profile-section">
              <h3 className="eyebrow">{t.profile.tabs.valuation}</h3>
              <ValuationTab p={profile.data} currency={currency} />
            </div>
            <div className="profile-section">
              <h3 className="eyebrow">{t.profile.tabs.analysts}</h3>
              <AnalystsTab p={profile.data} currency={currency} />
            </div>
            <div className="profile-section">
              <h3 className="eyebrow">{t.profile.tabs.dividend}</h3>
              <DividendTab p={profile.data} currency={currency} />
            </div>
            <div className="profile-section">
              <h3 className="eyebrow">{t.profile.tabs.market}</h3>
              <MarketTab p={profile.data} />
            </div>
          </div>
          <div className="profile-section profile-section-wide">
            <h3 className="eyebrow">{t.profile.tabs.profile}</h3>
            <ProfileTab p={profile.data} />
          </div>
          <p className="muted profile-footnote">{t.profile.footnote(profile.data.vix != null)}</p>
        </>
      )}
    </section>
  )
}

type Props = {
  /** Loaded by the stock page, which also needs the sector for similar stocks. */
  profile: { data?: InstrumentProfile; error?: string; loading: boolean }
  currency: string | null
}

export function ProfileTabs({ profile, currency }: Props) {
  const t = useT()
  const [tab, setTab] = useState<Tab>('profile')

  return (
    <section className="panel profile-tabs">
      <div className="segmented" role="group" aria-label={t.profile.tabsLabel}>
        {TABS.map((id) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {t.profile.tabs[id]}
          </button>
        ))}
      </div>

      <Status loading={profile.loading} error={profile.error} />
      {profile.data && (
        <div className="profile-content">
          {tab === 'profile' && <ProfileTab p={profile.data} />}
          {tab === 'valuation' && <ValuationTab p={profile.data} currency={currency} />}
          {tab === 'analysts' && <AnalystsTab p={profile.data} currency={currency} />}
          {tab === 'dividend' && <DividendTab p={profile.data} currency={currency} />}
          {tab === 'market' && <MarketTab p={profile.data} />}
        </div>
      )}
      {profile.data && <p className="muted profile-footnote">{t.profile.footnote(profile.data.vix != null)}</p>}
    </section>
  )
}
