import { useEffect } from 'react'

const SITE = 'TradeHelper'

/**
 * Tab title of the page, most specific first: "L'Oréal (OR.PA) · TradeHelper" (WCAG 2.4.2).
 * null keeps the site name alone, e.g. while the page's subject is loading.
 */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE}` : SITE
  }, [title])
}
