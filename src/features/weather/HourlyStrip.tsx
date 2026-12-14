import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import type { Forecast } from '../../types/weather'
import { upcomingHours } from '../../utils/forecast'
import { formatHour, relativeDay } from '../../utils/time'
import { formatPercent, formatTemperature } from '../../utils/units'
import { describeWeather } from '../../utils/weatherCodes'
import styles from './HourlyStrip.module.css'

/** Compact, horizontally scrolling next-N-hours readout for the side panel. */
export function HourlyStrip({ forecast, hours = 24 }: { forecast: Forecast; hours?: number }) {
  const now = useNow()
  const { units } = useUnits()
  const items = upcomingHours(forecast.hourly, now, hours)

  if (items.length === 0) {
    return <p className="muted">No hourly data is available for the coming hours.</p>
  }

  return (
    // Focusable so keyboard users can scroll it with the arrow keys.
    <ol className={styles.strip} tabIndex={0} aria-label={`Next ${items.length} hours, local time`}>
      {items.map((h, i) => {
        const label = i === 0 ? 'Now' : formatHour(h.time, forecast.timezone, units.clock)
        const newDay = i > 0 && formatHour(h.time, forecast.timezone, '24h') === '00:00'
        return (
          <li key={h.time.getTime()} className={styles.hour} data-new-day={newDay || undefined}>
            <span className={styles.time}>
              {newDay ? relativeDay(h.time, forecast.timezone, now) : label}
            </span>
            <span className={styles.temp} title={describeWeather(h.weatherCode)}>
              {formatTemperature(h.temperature, units.temperature, false)}
            </span>
            <span className={styles.rain}>
              <span className="visually-hidden">Chance of precipitation </span>
              {formatPercent(h.precipitationProbability)}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
