import { useSyncExternalStore } from 'react'

/** Beginner (default) or pro mode, kept in the browser. Pro hides the beginner help: glossary
 * tooltips, explanations under the chart and the order types. */
const KEY = 'mode'
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === 'pro'
  } catch {
    return false
  }
}

function apply(pro: boolean) {
  document.documentElement.dataset.mode = pro ? 'pro' : 'beginner'
}

apply(read())

export function setProMode(pro: boolean) {
  try {
    localStorage.setItem(KEY, pro ? 'pro' : 'beginner')
  } catch {
    // Private browsing: the mode lasts until the page is reloaded.
  }
  apply(pro)
  listeners.forEach((l) => l())
}

export function useProMode(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => document.documentElement.dataset.mode === 'pro',
  )
}

export function isProMode(): boolean {
  return read()
}
