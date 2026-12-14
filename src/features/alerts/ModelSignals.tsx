import { useMemo } from 'react'
import { useUnits } from '../../app/unitsContext'
import type { Forecast } from '../../types/weather'
import { upcomingHours } from '../../utils/forecast'
import { formatDay, formatHour } from '../../utils/time'
import { SIGNAL_HOURS, modelSignals, type ModelSignal } from './signalRules'
import styles from './ModelSignals.module.css'

/** Rule-based signals from the model forecast, kept visibly apart from official warnings. */
export function ModelSignals({ forecast, now }: { forecast: Forecast; now: Date }) {
  const { units } = useUnits()
  const hours = useMemo(() => upcomingHours(forecast.hourly, now, SIGNAL_HOURS), [forecast, now])
  const signals = useMemo(() => modelSignals(hours, units), [hours, units])
  const tz = forecast.timezone
  const when = (d: Date) => `${formatDay(d, tz)} ${formatHour(d, tz, units.clock)}`

  return (
    <div className={styles.signals}>
      <p className={styles.intro}>
        Calculated by Tempest from the Open-Meteo forecast for the next {hours.length} hours, using the rules shown.
        These are not warnings. A signal does not mean the event will happen, and no signal does not rule it out.
      </p>
      <ul className={styles.list}>
        {signals.map((s) => (
          <li key={s.id} className={styles.signal}>
            <h4 className={styles.title}>{s.title}</h4>
            <p className={styles.result} data-status={s.status}>
              <Result signal={s} when={when} span={hours.length} />
            </p>
            {s.detail && <p className={styles.detail}>{s.detail}</p>}
            <p className={styles.rule}>
              Rule: {s.rule}{' '}
              <a href={s.reference.url} target="_blank" rel="noreferrer">
                {s.reference.label}
              </a>
            </p>
          </li>
        ))}
      </ul>
      <div className={styles.notes}>
        <p>
          Most models do not forecast thunderstorms directly: they infer them from instability and report only
          code 95. CAPE is the energy available to rising air; high values make storms possible but do not mean
          they will form.
        </p>
        <p>
          Models rarely forecast hail itself (hail codes 96 and 99 come only from a few, such as DWD ICON over
          central Europe). The hail risk section below rates the hail environment with a separate index instead.
        </p>
      </div>
    </div>
  )
}

function Result({ signal: s, when, span }: { signal: ModelSignal; when: (d: Date) => string; span: number }) {
  if (s.status === 'no-data') return <>No model data for this rule.</>
  const gaps = s.missing > 0 ? ` ${s.missing} of ${span} hours had no value.` : ''
  if (s.status === 'not-met') return <>No hours meet this rule in the next {span} hours.{gaps}</>
  const n = s.hours.length
  return (
    <>
      <strong>
        {n} {n === 1 ? 'hour' : 'hours'} in the model
      </strong>
      , first {when(s.hours[0])}.{gaps}
    </>
  )
}
