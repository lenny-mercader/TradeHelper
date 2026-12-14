import { currentLocale } from './locale'
import { MESSAGES } from './messages'

/** An error or rejection the API sends as a code, so the site can word it in any language. */
export type Coded = { code: string; params?: Record<string, unknown>; message?: string }

type Params = Record<string, unknown>

/** The coded error in the current language; the API's English message if the code is new. */
export function coded({ code, params = {}, message }: Coded): string {
  const word = (MESSAGES[currentLocale()].errors as Record<string, ((p: Params) => string) | undefined>)[code]
  return word ? word(params) : (message ?? code)
}

/** A rejected order's reason: JSON {code, params}, or plain text on orders from before. */
export function orderReason(reason: string): string {
  if (!reason.startsWith('{')) return reason
  try {
    return coded(JSON.parse(reason) as Coded)
  } catch {
    return reason
  }
}
