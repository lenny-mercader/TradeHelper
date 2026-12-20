export type Sizing = {
  riskEur: number // what the trade may lose at the stop
  perShareEur: number // loss per share from entry to stop
  shares: number // whole shares
  valueEur: number
  capitalPercent: number
  reward: number | null // target gain / risk (R multiple)
}

/** How many shares to buy so that hitting the stop loses `risk` % of the capital. */
export function sizePosition(
  capital: number,
  riskPercent: number,
  entry: number,
  stop: number,
  target: number | null,
  eurPerUnit: number,
): Sizing | null {
  if (stop >= entry || eurPerUnit <= 0) return null
  const riskEur = (capital * riskPercent) / 100
  const perShareEur = (entry - stop) * eurPerUnit
  const shares = Math.floor(riskEur / perShareEur)
  const valueEur = shares * entry * eurPerUnit
  return {
    riskEur,
    perShareEur,
    shares,
    valueEur,
    capitalPercent: (valueEur / capital) * 100,
    reward: target != null && target > entry ? (target - entry) / (entry - stop) : null,
  }
}
