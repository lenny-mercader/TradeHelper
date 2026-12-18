import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

type Props = {
  /** The explanation, one or two sentences. */
  text: string
  children: ReactNode
  /** Shown under the explanation (a link to the glossary): the bubble stays open under the pointer. */
  more?: ReactNode
}

const BUBBLE_WIDTH = 300
/** Time for the pointer to travel from the term onto the bubble without it closing. */
const HIDE_DELAY_MS = 120

/**
 * A term explained on the spot (criterion H1): the explanation shows on hover, on keyboard
 * focus and on a tap (a tap focuses the term, M8), stays while the pointer moves onto it, and
 * Escape hides it (WCAG 1.4.13). A `title` attribute does none of that, and never shows to
 * keyboard or touch users.
 *
 * The bubble is rendered in <body> and positioned against the window, so neither a scrolling
 * table nor a pinned table column around the term can clip or cover it.
 */
export function Hint({ text, children, more }: Props) {
  const id = useId()
  const ref = useRef<HTMLSpanElement>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)

  function show() {
    clearTimeout(hideTimer.current)
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const width = Math.min(BUBBLE_WIDTH, window.innerWidth - 16)
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
    setAt({ left, top: r.bottom + 8 })
  }
  const hide = () => {
    clearTimeout(hideTimer.current)
    setAt(null)
  }
  const hideSoon = () => {
    clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setAt(null), HIDE_DELAY_MS)
  }

  // Fixed to the window: it would drift away from its term on scroll, so it closes instead.
  useEffect(() => {
    if (!at) return
    window.addEventListener('scroll', hide, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', hide, { capture: true })
  }, [at])

  useEffect(() => () => clearTimeout(hideTimer.current), [])

  return (
    <span
      ref={ref}
      className="hint-term"
      tabIndex={0}
      aria-describedby={id}
      onMouseEnter={show}
      onMouseLeave={hideSoon}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(e) => {
        if (e.key === 'Escape') hide()
      }}
    >
      {children}
      {createPortal(
        <span
          role="tooltip"
          id={id}
          className={`hint-bubble${at ? ' open' : ''}`}
          style={at ? { left: at.left, top: at.top } : undefined}
          onMouseEnter={() => clearTimeout(hideTimer.current)}
          onMouseLeave={hideSoon}
        >
          {text}
          {more && <span className="hint-more">{more}</span>}
        </span>,
        document.body,
      )}
    </span>
  )
}
