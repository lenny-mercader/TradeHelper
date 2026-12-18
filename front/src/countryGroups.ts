import { currentLocale, intlTag, type Locale } from './i18n/locale'

/** Groups countries by continent for the catalogue's filter accordion: checking a continent
 * selects every one of its countries that's actually present in the data. */
export type ContinentId = 'europe' | 'northAmerica' | 'asia' | 'oceania' | 'southAmerica'

/** Continent names are translated (t.continents[id]). */
export const CONTINENTS: { id: ContinentId; countries: string[] }[] = [
  {
    id: 'europe',
    countries: [
      'France',
      'Germany',
      'United Kingdom',
      'Spain',
      'Italy',
      'Netherlands',
      'Switzerland',
      'Ireland',
      'Luxembourg',
      'Belgium',
      'Sweden',
      'Denmark',
      'Norway',
      'Finland',
      'Austria',
      'Poland',
      'Portugal',
      'Greece',
      'Czech Republic',
      'Hungary',
      'Romania',
    ],
  },
  {
    id: 'northAmerica',
    countries: ['United States', 'Canada', 'Mexico'],
  },
  {
    id: 'asia',
    countries: [
      'Japan',
      'South Korea',
      'China',
      'Hong Kong',
      'Taiwan',
      'India',
      'Singapore',
      'Israel',
    ],
  },
  {
    id: 'oceania',
    countries: ['Australia', 'New Zealand'],
  },
  {
    id: 'southAmerica',
    countries: ['Brazil', 'Argentina', 'Chile', 'Colombia'],
  },
]

/** ISO codes of the countries the data names in English (Yahoo, Massive). */
const COUNTRY_CODE: Record<string, string> = {
  France: 'FR',
  Germany: 'DE',
  'United Kingdom': 'GB',
  Spain: 'ES',
  Italy: 'IT',
  Netherlands: 'NL',
  Switzerland: 'CH',
  Ireland: 'IE',
  Luxembourg: 'LU',
  Belgium: 'BE',
  Sweden: 'SE',
  Denmark: 'DK',
  Norway: 'NO',
  Finland: 'FI',
  Austria: 'AT',
  Poland: 'PL',
  Portugal: 'PT',
  Greece: 'GR',
  'Czech Republic': 'CZ',
  Hungary: 'HU',
  Romania: 'RO',
  'United States': 'US',
  Canada: 'CA',
  Mexico: 'MX',
  Japan: 'JP',
  'South Korea': 'KR',
  China: 'CN',
  'Hong Kong': 'HK',
  Taiwan: 'TW',
  India: 'IN',
  Singapore: 'SG',
  Israel: 'IL',
  Australia: 'AU',
  'New Zealand': 'NZ',
  Brazil: 'BR',
  Argentina: 'AR',
  Chile: 'CL',
  Colombia: 'CO',
  Bermuda: 'BM',
  'Cayman Islands': 'KY',
  Jersey: 'JE',
  Guernsey: 'GG',
  'South Africa': 'ZA',
  'United Arab Emirates': 'AE',
  // Smaller markets and offshore registrations seen in the catalogue (Yahoo's English names).
  Bahamas: 'BS',
  'British Virgin Islands': 'VG',
  Cambodia: 'KH',
  'Costa Rica': 'CR',
  Cyprus: 'CY',
  Gibraltar: 'GI',
  Indonesia: 'ID',
  'Isle of Man': 'IM',
  Jordan: 'JO',
  Kazakhstan: 'KZ',
  Macau: 'MO',
  Malaysia: 'MY',
  Monaco: 'MC',
  Panama: 'PA',
  Peru: 'PE',
  Philippines: 'PH',
  Thailand: 'TH',
  Turkey: 'TR',
  Uruguay: 'UY',
  Vietnam: 'VN',
}

/** Where Intl's official name is not the everyday one ("R.A.S. chinoise de Hong Kong"). */
const EVERYDAY: Partial<Record<Locale, Record<string, string>>> = {
  en: { HK: 'Hong Kong' },
  fr: { HK: 'Hong Kong' },
  es: { HK: 'Hong Kong' },
  ru: { HK: 'Гонконг', US: 'США', KR: 'Южная Корея', ZA: 'ЮАР' },
  zh: { HK: '中国香港' },
}

/** The market of cryptocurrencies, where stocks have a country (the API calls it "Crypto"). */
export const CRYPTO_MARKET = 'Crypto'
const CRYPTO_LABEL: Record<Locale, string> = {
  fr: 'Cryptomonnaies',
  en: 'Cryptocurrencies',
  es: 'Criptomonedas',
  ru: 'Криптовалюты',
  zh: '加密货币',
}

const displayNames = new Map<Locale, Intl.DisplayNames>()

/** A country's name in the site's language, from its English name in the data. */
export function countryLabel(country: string): string {
  if (country === CRYPTO_MARKET) return CRYPTO_LABEL[currentLocale()]
  const code = COUNTRY_CODE[country]
  if (!code) return country
  const locale = currentLocale()
  const everyday = EVERYDAY[locale]?.[code]
  if (everyday) return everyday
  let names = displayNames.get(locale)
  if (!names) {
    names = new Intl.DisplayNames([intlTag()], { type: 'region' })
    displayNames.set(locale, names)
  }
  return names.of(code) ?? country
}
