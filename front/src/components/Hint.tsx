import { type ReactNode, useEffect, useId, useRef, useState } from 'react'

type Props = {
  /** The explanation, one or two sentences. */
  text: string
  children: ReactNode
}

const BUBBLE_WIDTH = 300

/**
 * A term explained on the spot (criterion H1): the explanation shows on hover AND on keyboard
 * focus, stays while the pointer moves onto it, and Escape hides it (WCAG 1.4.13). A `title`
 * attribute does none of that, and never shows to keyboard users.
 *
 * The bubble is positioned against the window (fixed), so a scrolling table around the term
 * cannot clip it.
 */
export function Hint({ text, children }: Props) {
  const id = useId()
  const ref = useRef<HTMLSpanElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)

  function show() {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const left = Math.max(8, Math.min(r.left, window.innerWidth - BUBBLE_WIDTH - 8))
    setAt({ left, top: r.bottom + 8 })
  }
  const hide = () => setAt(null)

  // Fixed to the window: it would drift away from its term on scroll, so it closes instead.
  useEffect(() => {
    if (!at) return
    window.addEventListener('scroll', hide, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', hide, { capture: true })
  }, [at])

  return (
    <span
      ref={ref}
      className="hint-term"
      tabIndex={0}
      aria-describedby={id}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(e) => {
        if (e.key === 'Escape') hide()
      }}
    >
      {children}
      <span
        role="tooltip"
        id={id}
        className={`hint-bubble${at ? ' open' : ''}`}
        style={at ? { left: at.left, top: at.top } : undefined}
      >
        {text}
      </span>
    </span>
  )
}
