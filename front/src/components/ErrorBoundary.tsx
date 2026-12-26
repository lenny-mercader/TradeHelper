import { Component, type ReactNode } from 'react'
import { useT } from '../i18n/context'

type Props = {
  children: ReactNode
  /** Another value (the address, say) gives the content a new chance. */
  resetKey?: string
}

type State = { failed: boolean; resetKey?: string }

/** Without it, one error anywhere removes the whole site from the screen: a blank page. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, resetKey: this.props.resetKey }

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true }
  }

  static getDerivedStateFromProps({ resetKey }: Props, state: State): Partial<State> | null {
    return resetKey === state.resetKey ? null : { failed: false, resetKey }
  }

  render() {
    return this.state.failed ? <PageError /> : this.props.children
  }
}

function PageError() {
  const t = useT()
  return (
    <div className="wake-notice" role="alert">
      <p className="wake-title">{t.pageError.title}</p>
      <p className="muted">{t.pageError.text}</p>
      <button type="button" onClick={() => window.location.reload()}>
        {t.pageError.reload}
      </button>
    </div>
  )
}
