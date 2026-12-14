import type { Locale } from '../locale'
import { en } from './en'
import { es } from './es'
import { fr, type Messages } from './fr'
import { ru } from './ru'
import { zh } from './zh'

/** Every language has every text: a missing or extra key fails the type check. */
export const MESSAGES: Record<Locale, Messages> = { en, fr, es, ru, zh }
