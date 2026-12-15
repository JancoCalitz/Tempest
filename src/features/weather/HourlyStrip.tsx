import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { DirectionArrow, SkyIcon } from '../../components/weatherIcons'
import type { Forecast } from '../../types/weather'
import { upcomingHours } from '../../utils/forecast'
import { isDaylight } from '../../utils/sun'
import { formatHour, relativeDay } from '../../utils/time'
import { UNIT_LABELS, compassPoint, formatPercent, formatTemperature, formatWind } from '../../utils/units'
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
    <>
      {/* Focusable so keyboard users can scroll it with the arrow keys. */}
      <ol className={styles.strip} tabIndex={0} aria-label={`Next ${items.length} hours, local time`}>
        {items.map((h, i) => {
          const label = i === 0 ? 'Now' : formatHour(h.time, forecast.timezone, units.clock)
          const newDay = i > 0 && formatHour(h.time, forecast.timezone, '24h') === '00:00'
          return (
            <li key={h.time.getTime()} className={styles.hour} data-new-day={newDay || undefined}>
              <span className={styles.time}>
                {newDay ? relativeDay(h.time, forecast.timezone, now) : label}
              </span>
              <span className={styles.sky}>
                {h.weatherCode !== null && <SkyIcon code={h.weatherCode} day={isDaylight(h.time, forecast.daily) ?? true} />}
              </span>
              <span className={styles.temp}>
                {formatTemperature(h.temperature, units.temperature, false)}
              </span>
              <span className={styles.rain}>
                <span className="visually-hidden">Chance of precipitation </span>
                {formatPercent(h.precipitationProbability)}
              </span>
              <span className={styles.wind}>
                <span className="visually-hidden">Wind </span>
                {h.windDirection !== null && h.windSpeed !== null && <DirectionArrow from={h.windDirection} size={10} />}
                {formatWind(h.windSpeed, units.wind, false)}
                {h.windSpeed !== null && (
                  <span className="visually-hidden">
                    {` ${UNIT_LABELS.wind[units.wind]}`}
                    {h.windDirection !== null && ` from ${compassPoint(h.windDirection)}`}
                  </span>
                )}
              </span>
            </li>
          )
        })}
      </ol>
      <p className={styles.key}>
        Top to bottom: sky, temperature, chance of rain, wind in {UNIT_LABELS.wind[units.wind]}.
      </p>
    </>
  )
}
