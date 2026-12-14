/** Russian plural: 1 акция, 2 акции, 5 акций, 21 акция, 11 акций. */
export function ruPlural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

/** Thousands separators in the given language ("11 034", "11,034", "11.034"). */
export const count = (n: number, tag: string) => n.toLocaleString(tag)
