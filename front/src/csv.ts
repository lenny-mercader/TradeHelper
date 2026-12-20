import { intlTag } from './i18n/locale'

type Cell = string | number | null | undefined

/** CSV text a spreadsheet opens as-is: where the decimal mark is a comma (French, Spanish,
 * Russian), cells are separated by semicolons and numbers use a comma, like local exports. */
export function toCsv(rows: Cell[][], tag = intlTag()): string {
  const comma = (1.5).toLocaleString(tag).includes(',')
  const sep = comma ? ';' : ','
  const cell = (v: Cell) => {
    if (v == null) return ''
    const s = typeof v === 'number' ? (comma ? String(v).replace('.', ',') : String(v)) : v
    return s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return rows.map((r) => r.map(cell).join(sep)).join('\r\n')
}

/** Saves the rows as a .csv file (with a BOM so Excel reads the accents). */
export function downloadCsv(filename: string, rows: Cell[][]) {
  const blob = new Blob(['\uFEFF', toCsv(rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
