import { enUS, esES, frFR, ruRU, zhCN } from '@clerk/localizations'
import { ClerkProvider } from '@clerk/react'
import type { ReactNode } from 'react'
import { useI18n } from './context'

const CLERK_LOCALIZATION = { en: enUS, fr: frFR, es: esES, ru: ruRU, zh: zhCN }

/** Clerk's sign-in and account screens follow the site's language. */
export function LocalizedClerk({ publishableKey, children }: { publishableKey: string; children: ReactNode }) {
  const { locale } = useI18n()
  return (
    <ClerkProvider publishableKey={publishableKey} localization={CLERK_LOCALIZATION[locale]}>
      {children}
    </ClerkProvider>
  )
}
