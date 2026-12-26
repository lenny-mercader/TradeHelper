import { currentLocale, type Locale } from './i18n/locale'

/** Where an ETF is listed: Yahoo's exchange codes, as the API gives them (services/etf.py). */
export const EUROPE_EXCHANGES = [
  'PAR', 'GER', 'LSE', 'MIL', 'AMS', 'EBS', 'VIE', 'WSE', 'MCE', 'BRU', 'HEL', 'CPH', 'OSL', 'STO',
]
export const US_EXCHANGES = ['PCX', 'NGM', 'BTS', 'NYQ']

/** Exchanges known by their own name in every language. */
const PROPER: Record<string, string> = { PCX: 'NYSE Arca', NGM: 'Nasdaq', BTS: 'Cboe', NYQ: 'NYSE' }

/** The others go by their city (Frankfurt: Xetra, its electronic market). */
const CITIES: Record<Locale, Record<string, string>> = {
  fr: {
    PAR: 'Paris', GER: 'Francfort', LSE: 'Londres', MIL: 'Milan', AMS: 'Amsterdam', EBS: 'Zurich', VIE: 'Vienne',
    WSE: 'Varsovie', MCE: 'Madrid', BRU: 'Bruxelles', HEL: 'Helsinki', CPH: 'Copenhague', OSL: 'Oslo', STO: 'Stockholm',
  },
  en: {
    PAR: 'Paris', GER: 'Frankfurt', LSE: 'London', MIL: 'Milan', AMS: 'Amsterdam', EBS: 'Zurich', VIE: 'Vienna',
    WSE: 'Warsaw', MCE: 'Madrid', BRU: 'Brussels', HEL: 'Helsinki', CPH: 'Copenhagen', OSL: 'Oslo', STO: 'Stockholm',
  },
  es: {
    PAR: 'París', GER: 'Fráncfort', LSE: 'Londres', MIL: 'Milán', AMS: 'Ámsterdam', EBS: 'Zúrich', VIE: 'Viena',
    WSE: 'Varsovia', MCE: 'Madrid', BRU: 'Bruselas', HEL: 'Helsinki', CPH: 'Copenhague', OSL: 'Oslo', STO: 'Estocolmo',
  },
  ru: {
    PAR: 'Париж', GER: 'Франкфурт', LSE: 'Лондон', MIL: 'Милан', AMS: 'Амстердам', EBS: 'Цюрих', VIE: 'Вена',
    WSE: 'Варшава', MCE: 'Мадрид', BRU: 'Брюссель', HEL: 'Хельсинки', CPH: 'Копенгаген', OSL: 'Осло', STO: 'Стокгольм',
  },
  zh: {
    PAR: '巴黎', GER: '法兰克福', LSE: '伦敦', MIL: '米兰', AMS: '阿姆斯特丹', EBS: '苏黎世', VIE: '维也纳',
    WSE: '华沙', MCE: '马德里', BRU: '布鲁塞尔', HEL: '赫尔辛基', CPH: '哥本哈根', OSL: '奥斯陆', STO: '斯德哥尔摩',
  },
}

export const exchangeLabel = (code: string) => PROPER[code] ?? CITIES[currentLocale()][code] ?? code
