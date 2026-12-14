import { useT } from '../i18n/context'

type Props = {
  loading?: boolean
  error?: string
  loadingText?: string
}

/** Loading / error line shared by every page. Renders nothing once data is there. */
export function Status({ loading, error, loadingText }: Props) {
  const t = useT()
  if (error) {
    return (
      <p className="status status-error" role="alert">
        {t.status.error(error)}
      </p>
    )
  }
  if (loading) {
    return (
      <p className="status muted" role="status">
        <span className="status-spinner" aria-hidden="true" />
        {loadingText ?? t.status.loading}
      </p>
    )
  }
  return null
}
