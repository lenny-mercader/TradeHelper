const KEY = 'th:reloaded-at'
/** A page that still fails this soon after reloading has another problem: reloading won't help. */
const WAIT = 30_000

/**
 * Loads a part of the site kept in its own file. Each release replaces these files, so a page
 * left open since the previous one asks for a file that is gone: it reloads, once, to get the
 * current version (the address keeps what was on screen). Any other failure is passed on.
 */
export async function loadFresh<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load()
  } catch (error) {
    if (!navigator.onLine || reloadedLately()) throw error
    try {
      sessionStorage.setItem(KEY, String(Date.now()))
    } catch {
      throw error // without a trace of it, the page could reload forever
    }
    window.location.reload()
    return new Promise<T>(() => {}) // keeps the loading text until the page is replaced
  }
}

function reloadedLately() {
  try {
    return Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < WAIT
  } catch {
    return true
  }
}
