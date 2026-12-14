import { SignInButton, SignUpButton } from '@clerk/react'
import { useT } from '../i18n/context'

type Props = {
  message?: string
  /** Full-page welcome (watchlist, portfolio) instead of the compact homepage card. */
  title?: string
  points?: string[]
}

/** Shown instead of personal pages (watchlist, portfolio) to anonymous visitors. */
export function SignInPrompt({
  message: messageProp,
  title,
  points,
}: Props) {
  const t = useT()
  const message = messageProp ?? t.signInPrompt.default
  if (!title) {
    return (
      <div className="signin-prompt compact">
        <p className="muted">{message}</p>
        <SignInButton mode="modal">
          <button type="button" className="secondary">
            {t.site.signIn}
          </button>
        </SignInButton>
      </div>
    )
  }

  return (
    <section className="panel welcome">
      <span className="welcome-mark" aria-hidden="true">
        ◆
      </span>
      <h2>{title}</h2>
      <p className="muted">{message}</p>
      {points && (
        <ul className="welcome-points">
          {points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="welcome-actions">
        <SignUpButton mode="modal">
          <button type="button">{t.site.createAccount}</button>
        </SignUpButton>
        <SignInButton mode="modal">
          <button type="button" className="secondary">
            {t.site.signIn}
          </button>
        </SignInButton>
      </div>
    </section>
  )
}
