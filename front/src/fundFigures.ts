import type { InstrumentProfile } from './api'
import { formatCompactLocal, formatRatio } from './format'
import type { Messages } from './i18n/messages/fr'
import type { TermId } from './i18n/glossary'

type Figure = { key: string; label: string; value: string; note?: string; term?: TermId }

/** The figures under the chart of an ETF: what it costs first. */
export function fundFigures(t: Messages, p: InstrumentProfile): Figure[] {
  const fund = p.fund
  if (!fund) return []
  const cells: Figure[] = []
  if (fund.expense_ratio != null) {
    cells.push({
      key: 'fee',
      label: t.etf.fee,
      value: formatRatio(fund.expense_ratio),
      note: t.etf.feeNote(fund.expense_ratio * 10),
      term: 'expenseRatio',
    })
  }
  if (fund.dividend_yield) {
    cells.push({ key: 'div', label: t.etf.yield, value: formatRatio(fund.dividend_yield), term: 'dividendYield' })
  }
  if (fund.total_assets != null) {
    cells.push({ key: 'size', label: t.etf.size, value: formatCompactLocal(fund.total_assets, 'USD') })
  }
  return cells
}
