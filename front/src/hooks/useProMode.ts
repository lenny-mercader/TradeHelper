import { useSyncExternalStore } from 'react'

/** Beginner (default) or pro mode. Pro hides the beginner help: glossary tooltips, explanations
 * under the chart and the order types. It must be unlocked on the account (the quiz on the
 * profile page); the user's on/off choice is then kept in the browser. */
const KEY = 'mode'
const listeners = new Set<() => void>()
let unlocked = false

function wanted(): boolean {
  try {
    return localStorage.getItem(KEY) === 'pro'
  } catch {
    return false
  }
}

function apply() {
  // No document in unit tests (format.ts reads the mode through useCurrency).
  if (typeof document === 'undefined') return
  document.documentElement.dataset.mode = unlocked && wanted() ? 'pro' : 'beginner'
  listeners.forEach((l) => l())
}

apply()

/** Whether the signed-in account has unlocked pro mode (false when signed out). */
export function setProUnlocked(value: boolean) {
  if (value === unlocked) return
  unlocked = value
  apply()
}

export function setProMode(pro: boolean) {
  try {
    localStorage.setItem(KEY, pro ? 'pro' : 'beginner')
  } catch {
    // Private browsing: the mode lasts until the page is reloaded.
  }
  apply()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function useProMode(): boolean {
  return useSyncExternalStore(subscribe, () => document.documentElement.dataset.mode === 'pro')
}

export function useProUnlocked(): boolean {
  return useSyncExternalStore(subscribe, () => unlocked)
}

export function isProMode(): boolean {
  if (typeof document === 'undefined') return false
  return document.documentElement.dataset.mode === 'pro'
}
