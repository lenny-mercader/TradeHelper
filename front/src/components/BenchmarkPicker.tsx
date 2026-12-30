import { BENCHMARKS, type Benchmark } from '../api'
import { useT } from '../i18n/context'

/** The index a portfolio is compared with. */
export function BenchmarkPicker({
  value,
  onChange,
  className = 'risk-benchmark',
}: {
  value: Benchmark
  onChange: (b: Benchmark) => void
  className?: string
}) {
  const t = useT()
  return (
    <label className={className}>
      <span className="muted">{t.real.riskCompareWith}</span>{' '}
      <select aria-label={t.real.riskCompareWith} value={value} onChange={(e) => onChange(e.target.value as Benchmark)}>
        {(Object.keys(BENCHMARKS) as Benchmark[]).map((b) => (
          <option key={b} value={b}>
            {BENCHMARKS[b]}
          </option>
        ))}
      </select>
    </label>
  )
}
