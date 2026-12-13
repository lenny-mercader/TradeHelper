type Props = {
  loading?: boolean
  error?: string
  loadingText?: string
}

/** Loading / error line shared by every page. Renders nothing once data is there. */
export function Status({ loading, error, loadingText = 'Chargement…' }: Props) {
  if (error) {
    return (
      <p className="status status-error" role="alert">
        Impossible de charger ces données pour l’instant ({error}). Réessayez dans un moment.
      </p>
    )
  }
  if (loading) {
    return (
      <p className="status muted" role="status">
        <span className="status-spinner" aria-hidden="true" />
        {loadingText}
      </p>
    )
  }
  return null
}
