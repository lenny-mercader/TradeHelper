import { useAuth, useClerk } from '@clerk/react'
import { useEffect, useSyncExternalStore } from 'react'
import { api } from '../api'

/** Followed symbols of the signed-in user, loaded once and shared by every follow button. */
type State = { user: string | null; symbols: Set<string>; loaded: boolean; busy: Set<string> }

let state: State = { user: null, symbols: new Set(), loaded: false, busy: new Set() }
const listeners = new Set<() => void>()

function set(next: Partial<State>) {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

let loading: string | null = null

function ensureLoaded(user: string) {
  if ((state.user === user && state.loaded) || loading === user) return
  loading = user
  set({ user, symbols: new Set(), loaded: false })
  api
    .watchlist()
    .then((quotes) => {
      if (state.user === user) set({ symbols: new Set(quotes.map((q) => q.symbol)), loaded: true })
    })
    .catch(() => {
      // Buttons simply show "not followed"; following still works and fixes the state.
      if (state.user === user) set({ loaded: true })
    })
    .finally(() => {
      if (loading === user) loading = null
    })
}

/** Tells the shared state about a change made elsewhere (e.g. the stock page or "Ma liste"). */
export function markFollowed(symbol: string, followed: boolean) {
  const symbols = new Set(state.symbols)
  if (followed) symbols.add(symbol)
  else symbols.delete(symbol)
  set({ symbols })
}

/**
 * Whether a stock is in "Ma liste", and a toggle that works from any page. Signed out, the
 * toggle opens the sign-in dialog instead.
 */
export function useFollowed() {
  const { isSignedIn, userId } = useAuth()
  const clerk = useClerk()
  const snapshot = useSyncExternalStore(subscribe, () => state)

  useEffect(() => {
    if (isSignedIn && userId) ensureLoaded(userId)
    else if (state.user !== null) set({ user: null, symbols: new Set(), loaded: false })
  }, [isSignedIn, userId])

  const mine = isSignedIn && snapshot.user === userId

  async function toggle(symbol: string) {
    if (!isSignedIn) {
      clerk.openSignIn()
      return
    }
    if (state.busy.has(symbol)) return
    const wasFollowed = state.symbols.has(symbol)
    // Optimistic: the button flips at once, and flips back if the server refuses.
    markFollowed(symbol, !wasFollowed)
    set({ busy: new Set([...state.busy, symbol]) })
    try {
      await (wasFollowed ? api.unfollow(symbol) : api.follow(symbol))
    } catch (err) {
      markFollowed(symbol, wasFollowed)
      throw err
    } finally {
      const busy = new Set(state.busy)
      busy.delete(symbol)
      set({ busy })
    }
  }

  return {
    isFollowed: (symbol: string) => mine && snapshot.symbols.has(symbol),
    isBusy: (symbol: string) => snapshot.busy.has(symbol),
    toggle,
  }
}
