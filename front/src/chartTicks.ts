/**
 * Round axis marks that follow the values closely: the smallest round step that needs at most
 * `max` intervals. Zero is always among them, as every curve starts there.
 */
export function percentTicks(values: number[], max = 8): number[] {
  const low = Math.min(0, ...values)
  const high = Math.max(0, ...values)
  if (high === low) return [-1, 0, 1]
  const base = 10 ** Math.floor(Math.log10((high - low) / max))
  for (const factor of [1, 2, 5, 10, 20]) {
    const step = base * factor
    const first = Math.floor(low / step)
    const last = Math.ceil(high / step)
    if (last - first <= max) {
      return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(10)))
    }
  }
  return [low, 0, high]
}
