import { CRYPTO_MARKET, countryLabel } from './countryGroups'
import { currentLocale, type Locale } from './i18n/locale'

/** Yahoo's sectors (the API returns them in English) in each of the site's languages. */
const SECTORS: Record<Locale, Record<string, string>> = {
  en: {
    Technology: 'Technology',
    'Communication Services': 'Communication',
    'Consumer Cyclical': 'Consumer cyclical',
    'Consumer Defensive': 'Consumer staples',
    'Financial Services': 'Financials',
    Healthcare: 'Healthcare',
    Industrials: 'Industrials',
    Energy: 'Energy',
    'Basic Materials': 'Materials',
    'Real Estate': 'Real estate',
    Utilities: 'Utilities',
  },
  fr: {
    Technology: 'Technologie',
    'Communication Services': 'Communication',
    'Consumer Cyclical': 'Consommation cyclique',
    'Consumer Defensive': 'Consommation de base',
    'Financial Services': 'Finance',
    Healthcare: 'Santé',
    Industrials: 'Industrie',
    Energy: 'Énergie',
    'Basic Materials': 'Matériaux',
    'Real Estate': 'Immobilier',
    Utilities: 'Services publics',
  },
  es: {
    Technology: 'Tecnología',
    'Communication Services': 'Comunicaciones',
    'Consumer Cyclical': 'Consumo cíclico',
    'Consumer Defensive': 'Consumo básico',
    'Financial Services': 'Finanzas',
    Healthcare: 'Salud',
    Industrials: 'Industria',
    Energy: 'Energía',
    'Basic Materials': 'Materiales',
    'Real Estate': 'Inmobiliario',
    Utilities: 'Servicios públicos',
  },
  ru: {
    Technology: 'Технологии',
    'Communication Services': 'Связь',
    'Consumer Cyclical': 'Циклические потребительские товары',
    'Consumer Defensive': 'Товары первой необходимости',
    'Financial Services': 'Финансы',
    Healthcare: 'Здравоохранение',
    Industrials: 'Промышленность',
    Energy: 'Энергетика',
    'Basic Materials': 'Сырьё и материалы',
    'Real Estate': 'Недвижимость',
    Utilities: 'Коммунальные услуги',
  },
  zh: {
    Technology: '科技',
    'Communication Services': '通信服务',
    'Consumer Cyclical': '可选消费',
    'Consumer Defensive': '必需消费',
    'Financial Services': '金融',
    Healthcare: '医疗保健',
    Industrials: '工业',
    Energy: '能源',
    'Basic Materials': '原材料',
    'Real Estate': '房地产',
    Utilities: '公用事业',
  },
}

const OTHER: Record<Locale, string> = { en: 'Other', fr: 'Autres', es: 'Otros', ru: 'Прочее', zh: '其他' }

export const sectorLabel = (sector: string | null | undefined) => {
  // The portfolio files coins under "Crypto", like ETFs under "ETF".
  if (sector === CRYPTO_MARKET) return countryLabel(CRYPTO_MARKET)
  const locale = currentLocale()
  return sector ? (SECTORS[locale][sector] ?? sector) : OTHER[locale]
}
