import { useI18n } from '../context'
import type { Locale } from '../locale'
import { en } from './en'
import { es } from './es'
import { fr, type Glossary, type TermId } from './fr'
import { ru } from './ru'
import { zh } from './zh'

export type { TermId }

/** Every language has every term: a missing or extra one fails the type check. */
const GLOSSARIES: Record<Locale, Glossary> = { en, fr, es, ru, zh }

/** The glossary in the site's language. */
export const useGlossary = () => GLOSSARIES[useI18n().locale]
