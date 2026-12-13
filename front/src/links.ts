/** Catalogue link filtered on a sector and/or a country (Yahoo's English names, as stored). */
export function catalogUrl({ sector, country }: { sector?: string | null; country?: string | null }) {
  const p = new URLSearchParams()
  if (sector) p.set('sector', sector)
  if (country) p.append('country', country)
  return `/catalog?${p.toString()}`
}

export const stockUrl = (symbol: string) => `/stock/${encodeURIComponent(symbol)}`
