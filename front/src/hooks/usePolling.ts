import { useEffect, useState } from 'react'

/**
 * A counter that ticks every `intervalMs` while the tab is visible. Put it in a useApi key to
 * refetch periodically without polling hidden tabs.
 *
 * Coming back to the tab ticks right away only if the last tick is older than `intervalMs`:
 * visibility can flip many times a minute (switching tabs back and forth, embedded previews)
 * and must not turn into a burst of requests.
 */
export function usePolling(intervalMs: number, enabled = true) {
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let last = Date.now()
    const bump = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < intervalMs) return
      last = Date.now()
      setTick((t) => t + 1)
    }
    // Checks more often than it ticks, so a tab shown again catches up within a few seconds.
    const timer = setInterval(bump, Math.min(intervalMs, 5_000))
    document.addEventListener('visibilitychange', bump)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', bump)
    }
  }, [intervalMs, enabled])

  return tick
}
