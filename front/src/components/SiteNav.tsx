import { useRef, useState } from 'react'
import { NavLink } from 'react-router'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useT } from '../i18n/context'

/** Keep the keyboard order in sync with the two rows on a phone. */
export function SiteNav({ pro, count }: { pro: boolean; count: number }) {
  const t = useT()
  const phone = useMediaQuery('(max-width: 767px)')
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const research = (
    <>
      <NavLink to="/compare">
        {t.site.nav.compare}
        {count > 0 && (
          <span className="nav-count">
            {count}
            <span className="sr-only"> {t.site.selectedCount}</span>
          </span>
        )}
      </NavLink>
      <NavLink to="/news">{t.site.nav.news}</NavLink>
      <NavLink to="/glossary">{t.site.nav.glossary}</NavLink>
      {pro && <NavLink to="/calendar">{t.calendar.nav}</NavLink>}
    </>
  )
  const simulator = <NavLink to="/simulator">{t.site.nav.simulator}</NavLink>
  return (
    <nav
      aria-label={t.site.sections}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open && phone) {
          setOpen(false)
          toggle.current?.focus()
        }
      }}
    >
      <NavLink to="/" end>{t.site.nav.market}</NavLink>
      <NavLink to="/catalog">{t.site.nav.catalog}</NavLink>
      {!phone && research}
      <span className="nav-divider" aria-hidden="true" />
      <NavLink to="/watchlist">{t.site.nav.watchlist}</NavLink>
      <NavLink to="/portfolio">{t.site.nav.portfolio}</NavLink>
      {phone ? (
        <>
          <button
            ref={toggle}
            type="button"
            className="nav-more-toggle"
            aria-controls="extra-sections"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <span>{open ? t.site.navLess : t.site.navMore}</span>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              {open ? (
                <path d="m4 4 12 12M4 16 16 4" stroke="currentColor" strokeWidth="1.6" />
              ) : (
                <><circle cx="3" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="17" cy="10" r="1.6" /></>
              )}
            </svg>
          </button>
          <div className="nav-extra" id="extra-sections" hidden={!open}>
            {research}
            {simulator}
          </div>
        </>
      ) : simulator}
    </nav>
  )
}
