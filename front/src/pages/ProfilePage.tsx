import { type FormEvent, useState } from 'react'
import { SignInButton, useAuth } from '@clerk/react'
import { api } from '../api'
import { setProMode, setProUnlocked, useProUnlocked } from '../hooks/useProMode'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useT } from '../i18n/context'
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

/** The user's profile: pro mode, unlocked by a 3-question quiz on the basic risks. */
export function ProfilePage() {
  const t = useT()
  const p = t.profilePage
  useDocumentTitle(p.title)
  const { isSignedIn } = useAuth()
  const unlocked = useProUnlocked()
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

  return (
    <div className="profile-page">
      <h1>{p.title}</h1>
      {!isSignedIn ? (
        <div className="signin-prompt">
          <p className="muted">{p.signIn}</p>
          <SignInButton mode="modal">
            <button type="button" className="secondary">
              {t.site.signIn}
            </button>
          </SignInButton>
        </div>
      ) : (
        <section className="panel">
          <h2>{p.proTitle}</h2>
          {unlocked ? (
            <p className="up">{p.proUnlocked}</p>
          ) : (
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
          )}
        </section>
      )}
      {isSignedIn && unlocked && <MyAlerts />}
    </div>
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
    </section>
  )
}
