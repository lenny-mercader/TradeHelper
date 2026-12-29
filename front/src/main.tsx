import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import '@fontsource-variable/inter'
import '@fontsource-variable/fraunces/standard.css'
import '@fontsource-variable/onest'
import '@fontsource-variable/overpass-mono'
import '@fontsource-variable/sofia-sans'
import '@fontsource-variable/sofia-sans-condensed'
import '@fontsource-variable/unbounded'
import '@fontsource-variable/ysabeau-office'
import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/cormorant-garamond/latin-600.css'
import '@fontsource/cormorant-garamond/latin-500-italic.css'
import '@fontsource/cormorant-garamond/cyrillic-500.css'
import '@fontsource/cormorant-garamond/cyrillic-600.css'
import '@fontsource/cormorant-garamond/cyrillic-500-italic.css'
import './overpass.css'
import './index.css'
import './themes.css'
import './hooks/useSettings' // applies the chosen theme before the first render
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { I18nProvider } from './i18n/I18nProvider'
import { LocalizedClerk } from './i18n/LocalizedClerk'

// Public by design (it identifies the Clerk application, it grants nothing).
const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined

const root = createRoot(document.getElementById('root')!)

if (!publishableKey) {
  root.render(
    <p style={{ padding: 16 }}>
      Missing configuration: VITE_CLERK_PUBLISHABLE_KEY (front/.env.local locally, environment
      variable on Vercel).
    </p>,
  )
} else {
  root.render(
    <StrictMode>
      <I18nProvider>
        <LocalizedClerk publishableKey={publishableKey}>
          <BrowserRouter>
            <ErrorBoundary>
              <App />
            </ErrorBoundary>
          </BrowserRouter>
        </LocalizedClerk>
      </I18nProvider>
    </StrictMode>,
  )
}
