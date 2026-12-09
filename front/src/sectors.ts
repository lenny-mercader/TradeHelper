/** French names of Yahoo's sectors (the API returns them in English). */
const SECTOR_FR: Record<string, string> = {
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
}

export const OTHER_SECTOR = 'Autres'

export const sectorLabel = (sector: string | null | undefined) =>
  sector ? (SECTOR_FR[sector] ?? sector) : OTHER_SECTOR
