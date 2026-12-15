import { useMemo } from 'react'
import { scrollRegion } from '../../components/scrollRegion'
import type { DailyPoint } from '../../types/weather'
import { formatClock, relativeDay } from '../../utils/time'
import type { ClockFormat } from '../../utils/units'
import { RATING_TEXT, solunarDays, type SolunarEvent, type SolunarPeriod } from './solunar'
import styles from './Fishing.module.css'

const EVENT_TEXT: Record<SolunarEvent, string> = {
  overhead: 'moon overhead',
  underfoot: 'moon underfoot',
  moonrise: 'moonrise',
  moonset: 'moonset',
}

interface Props {
  lat: number
  lon: number
  daily: DailyPoint[]
  timeZone: string
  clock: ClockFormat
  now: Date
}

/** Moon phase and solunar feeding periods for the coming week. */
export function SolunarTimes({ lat, lon, daily, timeZone, clock, now }: Props) {
  const days = useMemo(() => solunarDays(daily, lat, lon), [daily, lat, lon])
  const time = (d: Date) => formatClock(d, timeZone, clock)
  const span = (p: SolunarPeriod) => `${time(p.start)}–${time(p.end)}`
  const next = days.flatMap((d) => d.periods).find((p) => p.end.getTime() > now.getTime())

  if (days.length === 0) {
    return <p className={styles.note}>The forecast has no days to work out moon times for.</p>
  }

  return (
    <>
      <p className={styles.moonToday}>
        <span className={styles.moonPhase}>
          {days[0].phaseName} · {Math.round(days[0].illumination * 100)}% lit
        </span>{' '}
        <span className={styles.muted}>
          · {RATING_TEXT[days[0].rating]} day ({days[0].rating} of 4)
        </span>
      </p>
      {next && (
        <p className={styles.summary}>
          Next {next.kind} period:{' '}
          <strong>
            {relativeDay(next.start, timeZone, now)} {span(next)}
          </strong>{' '}
          ({EVENT_TEXT[next.event]} at {time(next.peak)}).
        </p>
      )}
      <details className={styles.week}>
        <summary>This week</summary>
      <div className={styles.scroll} {...scrollRegion('Moon and solunar times by day')}>
        <table className={styles.table}>
          <caption className="visually-hidden">Moon phase and solunar periods for the next {days.length} days</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Moon</th>
              <th scope="col">Rise / set</th>
              <th scope="col">Major periods (2 h)</th>
              <th scope="col">Minor periods (1 h)</th>
              <th scope="col">Solunar rating</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => {
              const majors = d.periods.filter((p) => p.kind === 'major')
              const minors = d.periods.filter((p) => p.kind === 'minor')
              return (
                <tr key={d.date.getTime()}>
                  <th scope="row">{relativeDay(d.date, timeZone, now)}</th>
                  <td>
                    {d.phaseName} <span className={styles.muted}>· {Math.round(d.illumination * 100)}% lit</span>
                  </td>
                  <td className={`${styles.mono} ${styles.nowrap}`}>
                    {d.moonrise ? time(d.moonrise) : 'no rise'} / {d.moonset ? time(d.moonset) : 'no set'}
                  </td>
                  <td className={`${styles.mono} ${styles.nowrap}`}>
                    <PeriodList periods={majors} span={span} />
                  </td>
                  <td className={`${styles.mono} ${styles.nowrap}`}>
                    <PeriodList periods={minors} span={span} />
                  </td>
                  <td>
                    {RATING_TEXT[d.rating]} <span className={styles.muted}>({d.rating} of 4)</span>
                    {d.reasons.length > 0 && <span className={styles.why}> · {d.reasons.join('; ')}</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className={styles.note}>
        Solunar tables follow the old angler’s idea that fish feed most while the moon is overhead or underfoot (major
        periods) and as it rises or sets (minor periods), with the strongest days near new and full moon and when a major
        period falls around sunrise or sunset. It is a traditional guide, not a forecast: studies of it give mixed
        results, and wind, sea, water temperature and bait matter more. Moon times are worked out in your browser for
        this place and are within about 10 minutes.
      </p>
      </details>
    </>
  )
}

function PeriodList({ periods, span }: { periods: SolunarPeriod[]; span: (p: SolunarPeriod) => string }) {
  if (periods.length === 0) return <>—</>
  return (
    <>
      {periods.map((p, i) => (
        <span key={p.peak.getTime()}>
          {i > 0 && <br />}
          {span(p)} <span className={styles.muted}>{EVENT_TEXT[p.event].replace('moon ', '')}</span>
        </span>
      ))}
    </>
  )
}
