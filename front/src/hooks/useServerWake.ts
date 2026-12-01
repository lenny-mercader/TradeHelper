import { useCallback, useEffect, useState } from 'react'

/**
 * - `checking`: first health call in flight (shown as nothing, to avoid a flash when awake)
 * - `waking`: no answer yet after SHOW_AFTER_MS, the free Render instance is cold-starting
 * - `ready`: the API answered; pages can load their data
 * - `unreachable`: still no answer after GIVE_UP_MS
 */
export type ServerState = 'checking' | 'waking' | 'ready' | 'unreachable'

const SHOW_AFTER_MS = 1500
const ATTEMPT_TIMEOUT_MS = 20_000
const RETRY_DELAY_MS = 2000
const GIVE_UP_MS = 3 * 60_000

async function healthy(signal: AbortSignal): Promise<boolean> {
  try {
    const res = await fetch('/api/health', { signal, cache: 'no-store' })
    return res.ok
  } catch {
    return false // network error, proxy timeout or abort: try again
  }
}

/**
 * Waits for the backend to answer /api/health once per page load. The free hosting puts the
 * API to sleep after a while without visits; pages wait for it instead of firing requests that
 * would hang or time out during the cold start.
 */
export function useServerWake() {
  const [state, setState] = useState<ServerState>('checking')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const started = Date.now()
    const showTimer = setTimeout(
      () => setState((s) => (s === 'checking' ? 'waking' : s)),
      SHOW_AFTER_MS,
    )

    async function poll() {
      while (!controller.signal.aborted) {
        const attemptSignal = AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
        ])
        if (await healthy(attemptSignal)) {
          if (!controller.signal.aborted) setState('ready')
          return
        }
        if (Date.now() - started > GIVE_UP_MS) {
          if (!controller.signal.aborted) setState('unreachable')
          return
        }
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
      }
    }
    void poll()

    return () => {
      controller.abort()
      clearTimeout(showTimer)
    }
  }, [attempt])

  const retry = useCallback(() => {
    setState('waking')
    setAttempt((a) => a + 1)
  }, [])

  return { state, retry }
}
