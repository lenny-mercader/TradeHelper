import { useT } from '../../i18n/context'
import { STEPS, stepFor, type Timeframe, TIMEFRAMES } from '../../trading/bars'
import type { ChartSettings } from '../../trading/settings'

type Period = Pick<ChartSettings, 'timeframe' | 'steps'>

/** The period shown and, with `steps`, the length of a bar: for one chart, or for all of them. */
export function PeriodPicker({
  value: { timeframe: tf, steps },
  onChange,
  withSteps = true,
}: {
  value: Period
  onChange: (patch: Partial<Period>) => void
  withSteps?: boolean
}) {
  const t = useT()
  const step = stepFor(tf, steps?.[tf])
  return (
    <>
      <div className="segmented" role="group" aria-label={t.chart.timeframe}>
        {TIMEFRAMES.map((id: Timeframe) => (
          <button key={id} type="button" title={t.ranges.title[id]} aria-pressed={id === tf} onClick={() => onChange({ timeframe: id })}>
            {t.ranges.short[id]}
          </button>
        ))}
      </div>
      {withSteps && (
        <div className="segmented trading-steps" role="group" aria-label={t.priceChart.stepLabel}>
          {STEPS[tf].map(({ step: s }) => (
            <button key={s} type="button" aria-pressed={s === step} onClick={() => onChange({ steps: { ...steps, [tf]: s } })}>
              {t.priceChart.steps[s]}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
