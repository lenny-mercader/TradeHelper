import type { ServerState } from '../hooks/useServerWake'

type Props = {
  state: ServerState
  onRetry: () => void
}

/** Shown instead of the page while the free-tier backend is cold-starting. */
export function ServerWakeNotice({ state, onRetry }: Props) {
  if (state === 'checking' || state === 'ready') return null

  if (state === 'unreachable') {
    return (
      <div className="wake-notice" role="alert">
        <p className="wake-title">Le serveur ne répond pas</p>
        <p className="muted">
          Il met plus de temps que prévu à démarrer. Réessaie dans un instant.
        </p>
        <button type="button" onClick={onRetry}>
          Réessayer
        </button>
      </div>
    )
  }

  return (
    <div className="wake-notice" role="status" aria-live="polite">
      <span className="wake-spinner" aria-hidden="true" />
      <p className="wake-title">Réveil du serveur…</p>
      <p className="muted">
        TradeHelper est hébergé gratuitement : après un moment sans visite, le serveur se met en
        veille et met environ une minute à redémarrer. La page s'affichera automatiquement.
      </p>
    </div>
  )
}
