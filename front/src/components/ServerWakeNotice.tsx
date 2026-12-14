import type { ServerState } from '../hooks/useServerWake'
import { useT } from '../i18n/context'

type Props = {
  state: ServerState
  onRetry: () => void
}

/** Shown instead of the page while the free-tier backend is cold-starting. */
export function ServerWakeNotice({ state, onRetry }: Props) {
  const t = useT()
  if (state === 'checking' || state === 'ready') return null

  if (state === 'unreachable') {
    return (
      <div className="wake-notice" role="alert">
        <p className="wake-title">{t.wake.unreachableTitle}</p>
        <p className="muted">{t.wake.unreachableText}</p>
        <button type="button" onClick={onRetry}>
          {t.wake.retry}
        </button>
      </div>
    )
  }

  return (
    <div className="wake-notice" role="status" aria-live="polite">
      <span className="wake-spinner" aria-hidden="true" />
      <p className="wake-title">{t.wake.wakingTitle}</p>
      <p className="muted">{t.wake.wakingText}</p>
    </div>
  )
}
