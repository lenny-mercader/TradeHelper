import { useMediaQuery } from '../hooks/useMediaQuery'

type Props = {
  label: string
  accounts: { id: number | null; name: string; kind?: string }[]
  current: number | null
  onChoose: (id: number | null) => void
  /** While comparing portfolios there is no individual account in view. */
  comparingLabel?: string
}

/** A native picker on phones keeps every account reachable, even with long names. */
export function AccountPicker({ label, accounts, current, onChoose, comparingLabel }: Props) {
  const phone = useMediaQuery('(max-width: 767px)')
  if (phone) {
    return (
      <select
        className="account-picker"
        aria-label={label}
        value={comparingLabel ? 'comparing' : current ?? ''}
        onChange={(event) => onChoose(event.target.value ? Number(event.target.value) : null)}
      >
        {comparingLabel && <option value="comparing" disabled>{comparingLabel}</option>}
        {accounts.map(({ id, name, kind }) => (
          <option key={id ?? 'all'} value={id ?? ''}>{kind ? `${name} · ${kind}` : name}</option>
        ))}
      </select>
    )
  }
  return (
    <div className="segmented account-tabs" role="group" aria-label={label}>
      {accounts.map(({ id, name, kind }) => (
        <button type="button" key={id ?? 'all'} aria-pressed={!comparingLabel && id === current} onClick={() => onChoose(id)}>
          {name}
          {kind && <span className="muted small"> {kind}</span>}
        </button>
      ))}
    </div>
  )
}
