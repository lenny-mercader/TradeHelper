import { useState } from 'react'
import { setTheme, storedTheme, type Theme, THEMES } from '../hooks/useSettings'
import { useT } from '../i18n/context'

const COLORS = ['--bg', '--surface-2', '--text', '--muted', '--signature', '--up', '--down']

/** The theme, chosen on a card that shows its colors, its letters and its shapes. */
export function ThemeCards() {
  const p = useT().profilePage
  const [theme, setThemeState] = useState<Theme>(storedTheme)
  return (
    <fieldset className="theme-choice">
      <legend>
        <strong>{p.theme}</strong>
        <span className="muted small">{p.themeHint}</span>
      </legend>
      <div className="theme-cards">
        {THEMES.map((id) => (
          <label key={id} className="theme-card">
            <input
              type="radio"
              className="sr-only"
              name="theme"
              value={id}
              checked={id === theme}
              onChange={() => {
                setTheme(id)
                setThemeState(id)
              }}
            />
            <ThemePreview theme={id} />
            <span className="theme-card-name">
              {p.themes[id]}
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** A page reduced to its shapes. `data-theme` gives it the look of that theme (index.css). */
function ThemePreview({ theme }: { theme: Theme }) {
  return (
    <span className="theme-preview" data-theme={theme} aria-hidden="true">
      <span className="theme-preview-bar">
        <b>Aa</b>
        <i />
        <i />
        <i />
      </span>
      <span className="theme-preview-panel">
        <svg viewBox="0 0 120 58" preserveAspectRatio="none">
          <path d="M0 15H120M0 36H120" stroke="var(--grid)" vectorEffect="non-scaling-stroke" />
          <path d="M0 46 18 38 34 42 52 26 70 31 90 14 104 19 120 7V58H0Z" fill="var(--accent-soft)" />
          <path
            d="M0 46 18 38 34 42 52 26 70 31 90 14 104 19 120 7"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span className="theme-preview-rows">
          {['--up', '--down', '--up', '--up'].map((color, i) => (
            <span key={i}>
              <i />
              <i style={{ background: `var(${color})` }} />
            </span>
          ))}
        </span>
      </span>
      <span className="theme-preview-colors">
        {COLORS.map((color) => (
          <span key={color} style={{ background: `var(${color})` }} />
        ))}
      </span>
    </span>
  )
}
