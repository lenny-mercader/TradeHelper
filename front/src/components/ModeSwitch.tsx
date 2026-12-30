import { useEffect } from 'react'
import { useAuth } from '@clerk/react'
import { useNavigate } from 'react-router'
import { api } from '../api'
import { useApi } from '../hooks/useApi'
import { setProMode, setProUnlocked, useProMode, useProUnlocked } from '../hooks/useProMode'
import { useT } from '../i18n/context'

/** Beginner / pro switch, next to the site's name. Locked until the account passes the quiz:
 * a click then opens the profile page, where the quiz is. */
export function ModeSwitch() {
  const t = useT()
  const navigate = useNavigate()
  const { isSignedIn, userId } = useAuth()
  const profile = useApi(isSignedIn ? `profile-${userId}` : null, () => api.account())
  const unlocked = useProUnlocked()
  const pro = useProMode()

  useEffect(() => {
    setProUnlocked(Boolean(isSignedIn && profile.data?.pro_unlocked))
  }, [isSignedIn, profile.data])

  return (
    <button
      type="button"
      role="switch"
      aria-checked={pro}
      aria-label={t.site.modePro}
      className={unlocked ? 'mode-switch' : 'mode-switch locked'}
      title={!unlocked ? t.site.modeLockedHint : pro ? t.site.modeProHint : t.site.modeBeginnerHint}
      onClick={() => (unlocked ? setProMode(!pro) : navigate('/profile'))}
    >
      <span className="mode-track" aria-hidden="true">
        <span className="mode-thumb" />
      </span>
      <span className="mode-label">{t.site.modePro}</span>
      <span className="mode-compact">{t.site.modeCompact}</span>
      {!unlocked && (
        <svg className="mode-lock" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
          <path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      )}
    </button>
  )
}
