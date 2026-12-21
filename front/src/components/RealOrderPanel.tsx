import { useAuth } from '@clerk/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { realApi, type Quote } from '../api'
import { useApi } from '../hooks/useApi'
import { useT } from '../i18n/context'
import { RealTradeForm } from './RealTradeForm'
import { Status } from './Status'

/** Stock page: record a trade placed at the broker in one of the real accounts. */
export function RealOrderPanel({ quote }: { quote: Quote }) {
  const t = useT()
  const { isSignedIn, userId } = useAuth()
  const [open, setOpen] = useState(false)
  const accounts = useApi(open && isSignedIn ? `accounts:${userId}` : null, () => realApi.accounts())
  if (!isSignedIn) return null
  const list = accounts.data ?? []

  return (
    <section className="panel real-order">
      <div className="panel-head">
        <h2>{t.real.placedTitle}</h2>
        <button type="button" className="link" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t.stock.close : t.real.placedOpen}
        </button>
      </div>
      <p className="muted small">{t.real.placedHint}</p>
      {open && (
        <>
          <Status loading={accounts.loading} error={accounts.error} />
          {accounts.data && list.length === 0 && (
            <p className="small real-order-empty">
              {t.real.placedNoAccount} <Link to="/portfolio">{t.site.nav.portfolio}</Link>.
            </p>
          )}
          {list.length > 0 && (
            <>
              <RealTradeForm accounts={list} defaultAccount={list[0].id} fixed={quote} onSaved={() => {}} />
              <p className="small">
                <Link to="/portfolio">{t.real.seeAccounts}</Link>
              </p>
            </>
          )}
        </>
      )}
    </section>
  )
}
