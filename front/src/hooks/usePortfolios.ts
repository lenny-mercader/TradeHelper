import { api } from '../api'
import { useApi } from './useApi'
import { useStoredState } from './useStoredState'

/**
 * The simulator's portfolios and the one in use, shared by the simulator and the order form of a
 * stock's page, and remembered in this browser. `userId` null: not needed yet, nothing is loaded.
 */
export function usePortfolios(userId: string | null, version = 0) {
  const [stored, store] = useStoredState<{ id: number | null }>(`tradehelper:portfolio:${userId ?? ''}`, { id: null })
  const list = useApi(userId && `${userId}:${version}:portfolios`, () => api.portfolios(), { keepPrevious: true })
  const all = list.data ?? []
  // The one remembered may have been deleted from another device. Until the list is here it is
  // trusted, so that the page needn't wait for it.
  const known = list.data == null || all.some((p) => p.id === stored.id)
  const id = known ? stored.id : null
  return {
    all,
    /** Null: the first one, the server's default. */
    id,
    current: all.find((p) => p.id === id) ?? all[0] ?? null,
    choose: (next: number | null) => store({ id: next }),
  }
}
