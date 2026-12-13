import { useState } from 'react'
import { Link } from 'react-router'
import type { InstrumentProfile } from '../api'
import {
  formatCompactLocal,
  formatFractionPercent,
  formatLocal,
  formatRatio,
  formatVolume,
} from '../format'
import { countryLabel } from '../countryGroups'
import { catalogUrl } from '../links'
import { sectorLabel } from '../sectors'
import { Hint } from './Hint'
import { Status } from './Status'

const TABS = ['Profil', 'Valorisation', 'Analystes', 'Dividende', 'Marché'] as const
type Tab = (typeof TABS)[number]

const DASH = '—'

const RECOMMENDATION_LABELS: Record<string, string> = {
  strong_buy: 'Achat fort',
  buy: 'Achat',
  hold: 'Conserver',
  underperform: 'Sous-performance',
  sell: 'Vente',
}

/** French decimals ("28,8"), as everywhere else on the site. */
const decimal = (v: number | null | undefined, digits: number) =>
  v == null ? DASH : v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })

function Field({ label, value, hint, to, lang }: { label: string; value: string; hint?: string; to?: string; lang?: string }) {
  return (
    <div className="profile-field">
      <span className="eyebrow">{hint ? <Hint text={hint}>{label}</Hint> : label}</span>
      <strong lang={lang}>{to ? <Link to={to} title="Voir ces actions dans le catalogue">{value}</Link> : value}</strong>
    </div>
  )
}

function ProfilTab({ p }: { p: InstrumentProfile }) {
  const [expanded, setExpanded] = useState(false)
  const long = (p.summary?.length ?? 0) > 420
  return (
    <>
      {p.summary && (
        <div className="profile-summary-wrap">
          <p className="muted small profile-summary-note">Description fournie par Yahoo Finance, en anglais.</p>
          <p className={`profile-summary${long && !expanded ? ' clamped' : ''}`} lang="en">
            {p.summary}
          </p>
          {long && (
            <button type="button" className="link read-more" onClick={() => setExpanded((e) => !e)}>
              {expanded ? 'Réduire' : 'Lire la suite'}
            </button>
          )}
        </div>
      )}
      <div className="profile-grid">
        <Field label="Secteur" value={p.sector ? sectorLabel(p.sector) : DASH} to={p.sector ? catalogUrl({ sector: p.sector }) : undefined} />
        <Field label="Industrie" value={p.industry ?? DASH} lang={p.industry ? 'en' : undefined} />
        <Field label="Pays" value={p.country ? countryLabel(p.country) : DASH} to={p.country ? catalogUrl({ country: p.country }) : undefined} />
        <Field label="Employés" value={p.employees != null ? formatVolume(p.employees) : DASH} />
        {p.website && (
          <div className="profile-field">
            <span className="eyebrow">Site web</span>
            <a href={p.website} target="_blank" rel="noreferrer">
              {p.website.replace(/^https?:\/\//, '')}
              <span aria-hidden="true"> ↗</span>
              <span className="sr-only"> (nouvel onglet)</span>
            </a>
          </div>
        )}
      </div>
    </>
  )
}

function ValorisationTab({ p, currency }: { p: InstrumentProfile; currency: string | null }) {
  return (
    <div className="profile-grid">
      <Field label="Capitalisation" value={formatCompactLocal(p.market_cap, currency)} hint="Valeur en bourse de toutes les actions de l’entreprise." />
      <Field label="Valeur d'entreprise" value={formatCompactLocal(p.enterprise_value, currency)} hint="Capitalisation plus la dette nette : le prix pour racheter toute l’entreprise." />
      <Field label="PER" value={decimal(p.trailing_pe, 1)} hint="Price Earnings Ratio : cours divisé par le bénéfice par action des 12 derniers mois. Plus il est élevé, plus l’action est chère." />
      <Field label="PER prévisionnel" value={decimal(p.forward_pe, 1)} hint="Même ratio, calculé sur le bénéfice attendu l’an prochain par les analystes." />
      <Field label="Prix / valeur comptable" value={decimal(p.price_to_book, 2)} hint="Capitalisation divisée par les fonds propres inscrits au bilan." />
      <Field label="Bénéfice par action" value={formatLocal(p.eps, currency)} hint="Bénéfice net des 12 derniers mois divisé par le nombre d’actions." />
      <Field label="Marge bénéficiaire" value={formatFractionPercent(p.profit_margin)} hint="Part du chiffre d’affaires qui reste en bénéfice net." />
      <Field label="Rentabilité des capitaux (ROE)" value={formatFractionPercent(p.return_on_equity)} hint="Return On Equity : bénéfice net rapporté aux fonds propres." />
      <Field label="Dette / fonds propres" value={formatRatio(p.debt_to_equity)} hint="Endettement rapporté aux fonds propres : plus il est haut, plus l’entreprise est endettée." />
    </div>
  )
}

function AnalystesTab({ p, currency }: { p: InstrumentProfile; currency: string | null }) {
  if (p.analyst_count == null) {
    return <p className="muted">Aucun avis d'analyste disponible pour cette action.</p>
  }
  return (
    <div className="profile-grid">
      <Field
        label="Recommandation"
        value={p.recommendation ? (RECOMMENDATION_LABELS[p.recommendation] ?? p.recommendation) : DASH}
      />
      <Field label="Objectif de cours moyen" value={formatLocal(p.target_mean_price, currency)} />
      <Field label="Nombre d'analystes" value={String(p.analyst_count)} />
    </div>
  )
}

function DividendeTab({ p, currency }: { p: InstrumentProfile; currency: string | null }) {
  return (
    <div className="profile-grid">
      <Field label="Rendement du dividende" value={formatRatio(p.dividend_yield)} hint="Dividende annuel divisé par le cours." />
      <Field label="Plus haut (52 sem.)" value={formatLocal(p.week52_high, currency)} />
      <Field label="Plus bas (52 sem.)" value={formatLocal(p.week52_low, currency)} />
      <Field label="Volume moyen" value={formatVolume(p.average_volume)} />
    </div>
  )
}

function MarcheTab({ p }: { p: InstrumentProfile }) {
  return (
    <div className="profile-grid">
      <Field
        label="Transactions aujourd'hui"
        value={p.is_us ? (p.transactions_today != null ? formatVolume(p.transactions_today) : DASH) : 'Non disponible'}
      />
      <Field label="VIX (volatilité du marché US)" value={decimal(p.vix?.value, 1)} hint="Indice de la peur : la volatilité attendue du S&P 500 sur 30 jours." />
      {p.vix && <Field label="Niveau" value={p.vix.label} />}
    </div>
  )
}

type Props = {
  /** Loaded by the stock page, which also needs the sector for similar stocks. */
  profile: { data?: InstrumentProfile; error?: string; loading: boolean }
  currency: string | null
}

export function ProfileTabs({ profile, currency }: Props) {
  const [tab, setTab] = useState<Tab>('Profil')

  return (
    <section className="panel profile-tabs">
      <div className="segmented" role="group" aria-label="Informations complémentaires">
        {TABS.map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      <Status loading={profile.loading} error={profile.error} />
      {profile.data && (
        <div className="profile-content">
          {tab === 'Profil' && <ProfilTab p={profile.data} />}
          {tab === 'Valorisation' && <ValorisationTab p={profile.data} currency={currency} />}
          {tab === 'Analystes' && <AnalystesTab p={profile.data} currency={currency} />}
          {tab === 'Dividende' && <DividendeTab p={profile.data} currency={currency} />}
          {tab === 'Marché' && <MarcheTab p={profile.data} />}
        </div>
      )}
      {profile.data && (
        <p className="muted profile-footnote">
          Données Yahoo Finance{profile.data.vix ? ' et CBOE (VIX)' : ''}, informatives, non mises
          à jour en continu.
        </p>
      )}
    </section>
  )
}
