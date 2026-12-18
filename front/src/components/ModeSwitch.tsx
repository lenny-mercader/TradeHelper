import { useT } from '../i18n/context'
import { setProMode, useProMode } from '../hooks/useProMode'

/** Beginner / pro switch, next to the site's name. */
export function ModeSwitch() {
  const t = useT()
  const pro = useProMode()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={pro}
      className="mode-switch"
      title={pro ? t.site.modeProHint : t.site.modeBeginnerHint}
      onClick={() => setProMode(!pro)}
    >
      <span className="mode-track" aria-hidden="true">
        <span className="mode-thumb" />
      </span>
      {t.site.modePro}
    </button>
  )
}
