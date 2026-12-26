import { type FormEvent, useState } from 'react'
import { SignInButton, useAuth } from '@clerk/react'
import { useSearchParams } from 'react-router'
import { api } from '../api'
import { setProMode, setProUnlocked, useProMode, useProUnlocked } from '../hooks/useProMode'
import { chosenCurrency, DISPLAY_CURRENCIES, type DisplayCurrency, setChosenCurrency } from '../hooks/useCurrency'
import {
  CHART_RANGES,
  type ChartRangeId,
  type ChartView,
  setDefaultRange,
  PRICE_MODES,
  type PriceMode,
  setDefaultView,
  setPriceMode,
  setTheme,
  storedPriceMode,
  storedRange,
  storedTheme,
  storedView,
  type Theme,
  THEMES,
} from '../hooks/useSettings'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useT } from '../i18n/context'
import { LanguageSelect } from '../components/LanguagePicker'
import { AlertList } from '../components/AlertList'
import { Status } from '../components/Status'
import { useApi } from '../hooks/useApi'

/** Question ids and answer ids, as the server checks them (services/profile.py). */
const QUIZ = {
  stop_loss: ['guaranteed', 'not_guaranteed', 'cancelled'],
  past_performance: ['will_rise', 'no_guarantee', 'safe'],
  max_loss: ['nothing', 'half', 'all_invested'],
} as const
type Question = keyof typeof QUIZ

type Tab = 'pro' | 'display' | 'charts' | 'alerts'

/** Profile and settings: a menu on the side, one panel at a time (?tab= in the URL). */
export function ProfilePage() {
  const t = useT()
  const p = t.profilePage
  useDocumentTitle(p.title)
  const { isSignedIn } = useAuth()
  const unlocked = useProUnlocked()
  const [params, setParams] = useSearchParams()
  const tabs: Tab[] = isSignedIn && unlocked ? ['pro', 'display', 'charts', 'alerts'] : ['pro', 'display', 'charts']
  const asked = params.get('tab') as Tab | null
  const tab: Tab = asked && tabs.includes(asked) ? asked : 'pro'

  return (
    <div className="profile-page">
      <h1>{p.title}</h1>
      <div className="settings">
        <nav className="settings-menu" aria-label={p.title}>
          {tabs.map((id) => (
            <button
              key={id}
              type="button"
              aria-current={id === tab ? 'page' : undefined}
              onClick={() => setParams(id === 'pro' ? {} : { tab: id }, { replace: true })}
            >
              {p.tabs[id]}
            </button>
          ))}
        </nav>
        <div className="settings-panel">
          {tab === 'pro' && (isSignedIn ? <ProPanel /> : <SignIn />)}
          {tab === 'display' && <DisplayPanel />}
          {tab === 'charts' && <ChartsPanel />}
          {tab === 'alerts' && <MyAlerts />}
        </div>
      </div>
    </div>
  )
}

function SignIn() {
  const t = useT()
  return (
    <section className="panel signin-prompt">
      <p className="muted">{t.profilePage.signIn}</p>
      <SignInButton mode="modal">
        <button type="button" className="secondary">
          {t.site.signIn}
        </button>
      </SignInButton>
    </section>
  )
}

/** Pro mode: the quiz until unlocked, then the on/off switch and the display currency. */
function ProPanel() {
  const t = useT()
  const p = t.profilePage
  const unlocked = useProUnlocked()
  const pro = useProMode()
  const [answers, setAnswers] = useState<Partial<Record<Question, string>>>({})
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const complete = Object.keys(QUIZ).every((q) => answers[q as Question])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setWrong(false)
    setError(null)
    try {
      await api.unlockPro(answers as Record<string, string>)
      setProUnlocked(true)
      setProMode(true)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      // The server answers {code: "quiz_failed"} for wrong answers; anything else is a real error.
      if (message === 'quiz_failed') setWrong(true)
      else setError(message)
    } finally {
      setBusy(false)
    }
  }

  if (!unlocked) {
    return (
      <section className="panel">
        <h2>{p.proTitle}</h2>
        <form className="quiz" onSubmit={submit}>
          <p className="muted">{p.proLocked}</p>
          {(Object.keys(QUIZ) as Question[]).map((q, i) => (
            <fieldset key={q}>
              <legend>
                {i + 1}. {p.questions[q].q}
              </legend>
              {QUIZ[q].map((a) => (
                <label key={a}>
                  <input
                    type="radio"
                    name={q}
                    value={a}
                    checked={answers[q] === a}
                    onChange={() => setAnswers((prev) => ({ ...prev, [q]: a }))}
                  />
                  {(p.questions[q].a as Record<string, string>)[a]}
                </label>
              ))}
            </fieldset>
          ))}
          {wrong && <p className="error">{p.wrong}</p>}
          {error && <p className="error">{error}</p>}
          <button type="submit" disabled={busy || !complete}>
            {busy ? p.sending : p.submit}
          </button>
        </form>
      </section>
    )
  }
  return (
    <section className="panel settings-list">
      <h2>{p.proTitle}</h2>
      <p className="up">{p.proUnlocked}</p>
      <label className="setting">
        <span>
          <strong>{p.proSwitch}</strong>
          <span className="muted small">{p.proSwitchHint}</span>
        </span>
        <input type="checkbox" checked={pro} onChange={(e) => setProMode(e.target.checked)} />
      </label>
      <label className="setting">
        <span>
          <strong>{p.currency}</strong>
          <span className="muted small">{pro ? t.macro.currencyHint : p.currencyNeedsPro}</span>
        </span>
        <select
          value={chosenCurrency()}
          disabled={!pro}
          onChange={(e) => setChosenCurrency(e.target.value as DisplayCurrency)}
        >
          {DISPLAY_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
    </section>
  )
}

function DisplayPanel() {
  const t = useT()
  const p = t.profilePage
  const [theme, setThemeState] = useState<Theme>(storedTheme)
  const [price, setPrice] = useState<PriceMode>(storedPriceMode)
  return (
    <section className="panel settings-list">
      <h2>{p.tabs.display}</h2>
      <label className="setting setting-stacked">
        <span>
          <strong>{p.price}</strong>
          <span className="muted small">{p.priceHint}</span>
        </span>
        <select
          value={price}
          onChange={(e) => {
            const next = e.target.value as PriceMode
            setPriceMode(next)
            setPrice(next)
          }}
        >
          {PRICE_MODES.map((id) => (
            <option key={id} value={id}>
              {p.prices[id]}
            </option>
          ))}
        </select>
      </label>
      <label className="setting">
        <span>
          <strong>{p.theme}</strong>
          <span className="muted small">{p.themeHint}</span>
        </span>
        <select
          value={theme}
          onChange={(e) => {
            const next = e.target.value as Theme
            setTheme(next)
            setThemeState(next)
          }}
        >
          {THEMES.map((id) => (
            <option key={id} value={id}>
              {p.themes[id]}
            </option>
          ))}
        </select>
      </label>
      <div className="setting">
        <span>
          <strong>{p.language}</strong>
        </span>
        <LanguageSelect />
      </div>
    </section>
  )
}

function ChartsPanel() {
  const t = useT()
  const p = t.profilePage
  const [range, setRange] = useState<ChartRangeId>(storedRange)
  const [view, setView] = useState<ChartView | null>(storedView)
  return (
    <section className="panel settings-list">
      <h2>{p.tabs.charts}</h2>
      <label className="setting">
        <span>
          <strong>{p.chartRange}</strong>
          <span className="muted small">{p.chartRangeHint}</span>
        </span>
        <select
          value={range}
          onChange={(e) => {
            const next = e.target.value as ChartRangeId
            setDefaultRange(next)
            setRange(next)
          }}
        >
          {CHART_RANGES.map((id) => (
            <option key={id} value={id}>
              {t.ranges.short[id]}
            </option>
          ))}
        </select>
      </label>
      <label className="setting">
        <span>
          <strong>{p.chartView}</strong>
          <span className="muted small">{p.chartViewHint}</span>
        </span>
        <select
          value={view ?? 'line'}
          onChange={(e) => {
            const next = e.target.value as ChartView
            setDefaultView(next)
            setView(next)
          }}
        >
          <option value="line">{t.priceChart.lineView}</option>
          <option value="candles">{t.chart.candles}</option>
        </select>
      </label>
    </section>
  )
}

function MyAlerts() {
  const t = useT()
  const { userId } = useAuth()
  const all = useApi(`alerts-${userId}`, () => api.alerts())
  return (
    <section className="panel">
      <h2>{t.alerts.mine}</h2>
      <Status loading={all.loading} error={all.error} />
      {all.data && <AlertList alerts={all.data} onChange={all.reload} />}
      <p className="muted small">{t.alerts.how}</p>
      <AlertEmails />
    </section>
  )
}

/** E-mails of triggered alerts, sent by the jobs to the account's address. */
function AlertEmails() {
  const t = useT()
  const p = t.profilePage
  const { userId } = useAuth()
  const account = useApi(`account-${userId}`, () => api.account())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const email = account.data?.alert_email ?? null

  async function toggle(enabled: boolean) {
    setBusy(true)
    setError(null)
    try {
      await api.setAlertEmail(enabled)
      account.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="settings-list">
      <label className="setting">
        <span>
          <strong>{p.alertEmails}</strong>
          <span className="muted small">{email ? p.alertEmailsTo(email) : p.alertEmailsHint}</span>
        </span>
        <input
          type="checkbox"
          checked={email != null}
          disabled={busy || !account.data}
          onChange={(e) => toggle(e.target.checked)}
        />
      </label>
      {error && <p className="error">{error}</p>}
    </div>
  )
}
