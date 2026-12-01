import { SignInButton } from '@clerk/react'

/** Shown instead of personal pages (watchlist, portfolio) to anonymous visitors. */
export function SignInPrompt({ message = 'Connectez-vous pour accéder à la liste de suivi.' }) {
  return (
    <div className="panel signin-prompt">
      <p>{message}</p>
      <SignInButton mode="modal">
        <button type="button">Se connecter</button>
      </SignInButton>
    </div>
  )
}
