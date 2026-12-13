import { type RefObject, useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

/**
 * On every page change (not on the first load, nor when only the query string changes, e.g. a
 * filter): back to the top, and keyboard / screen reader focus moved to the new page's content,
 * as a full page load would do. Without it, a link clicked at the bottom of a page opens the next
 * one scrolled down, with focus left on a link that no longer exists.
 */
export function useRouteFocus(main: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [pathname, main])
}
