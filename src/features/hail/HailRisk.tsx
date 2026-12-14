import { useEffect, useMemo, useState } from 'react'
import { useUnits } from '../../app/unitsContext'
import { ErrorState, LoadingState } from '../../components/States'
import { WeatherServiceError, fetchHail } from '../../services/openMeteo'
import type { HailForecast } from '../../types/weather'
import { formatTemperature, formatWind } from '../../utils/units'
import { formatHour, relativeDay } from '../../utils/time'
import { SourceNote } from '../weather/SourceNote'
import { HAIL_LEVEL_TEXT, hailLevel, summariseHail, type HailHour } from './hailSummary'
import styles from './HailRisk.module.css'

const SHARPPY_URL = 'https://github.com/sharppy/SHARPpy/blob/main/sharppy/sharptab/params.py'

type HailState =
  | { status: 'loading' }
  | { status: 'ready'; forecast: HailForecast }
  | { status: 'error'; message: string; retryAfter?: number }

function useHail(lat: number, lon: number, attempt: number): HailState {
  const key = `${lat},${lon}#${attempt}`
  const [result, setResult] = useState<{ key: string; state: HailState } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetchHail(lat, lon, controller.signal).then(
      (forecast) => setResult({ key, state: { status: 'ready', forecast } }),
      (err: unknown) => {
        if (controller.signal.aborted) return
        const e = err instanceof WeatherServiceError ? err : null
        setResult({
          key,
          state: { status: 'error', message: e?.message ?? 'The hail index could not be loaded.', retryAfter: e?.retryAfter },
        })
      },
    )
    return () => controller.abort()
  }, [key, lat, lon])
  return result?.key === key ? result.state : { status: 'loading' }
}

/**
 * Hourly Significant Hail Parameter for a place: the highest value, the
 * highest per day and what drove the peak. A model-derived index, labelled as
 * such and kept apart from official warnings.
 */
export function HailRisk({ lat, lon, timeZone, now }: { lat: number; lon: number; timeZone: string; now: Date }) {
  const [attempt, setAttempt] = useState(0)
  const state = useHail(lat, lon, attempt)
  const { units } = useUnits()
  const summary = useMemo(
    () => (state.status === 'ready' ? summariseHail(state.forecast, now, timeZone) : null),
    [state, now, timeZone],
  )

  if (state.status === 'loading') return <LoadingState label="Working out the hail index…" />
  if (state.status === 'error') {
    return (
      <ErrorState
        title="Hail index unavailable"
        message={state.retryAfter ? `${state.message} Wait about ${state.retryAfter} seconds.` : state.message}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    )
  }

  const when = (h: HailHour) => `${relativeDay(h.time, timeZone, now)} ${formatHour(h.time, timeZone, units.clock)}`
  const peak = summary?.peak ?? null

  return (
    <div className={styles.hail}>
      <p className={styles.intro}>
        The Significant Hail Parameter (SHIP), worked out by Tempest from the model forecast for the next{' '}
        {summary?.hours ?? 0} hours. It rates whether the air would support large hail if thunderstorms form. It
        is not a forecast that storms or hail will happen.
      </p>

      {!summary || !peak ? (
        <p className={styles.empty}>
          No hail index for these hours: the model sent no upper-air values for this place. That is missing data,
          not a low risk.
        </p>
      ) : (
        <>
          <p className={styles.headline} data-level={hailLevel(peak.estimate.ship)}>
            Highest <strong className={styles.value}>{peak.estimate.ship.toFixed(1)}</strong>{' '}
            <span className={styles.level}>{HAIL_LEVEL_TEXT[hailLevel(peak.estimate.ship)]}</span>, {when(peak)}
          </p>

          <ul className={styles.days} aria-label="Highest hail index per day">
            {summary.days.map((d) => (
              <li key={d.key} className={styles.day}>
                <span className={styles.dayName}>{relativeDay(d.start, timeZone, now)}</span>
                {d.peak ? (
                  <>
                    <span className={styles.mono}>{d.peak.estimate.ship.toFixed(1)}</span>
                    <span className={styles.dayLevel} data-level={hailLevel(d.peak.estimate.ship)}>
                      {HAIL_LEVEL_TEXT[hailLevel(d.peak.estimate.ship)]}
                    </span>
                  </>
                ) : (
                  <span className={styles.dayLevel}>No data</span>
                )}
                {d.peak && d.missing > 0 && (
                  <span className={styles.gap}>
                    {d.missing} of {d.hours} hours missing
                  </span>
                )}
              </li>
            ))}
          </ul>

          <details className={styles.ingredients}>
            <summary>What drives the highest hour ({when(peak)})</summary>
            <dl className={styles.facts}>
              <div>
                <dt>Instability (CAPE)</dt>
                <dd className={styles.mono}>{Math.round(peak.estimate.cape)} J/kg</dd>
              </div>
              <div>
                <dt>Moisture, mixing ratio*</dt>
                <dd className={styles.mono}>{peak.estimate.mixingRatio.toFixed(1)} g/kg</dd>
              </div>
              <div>
                <dt>Lapse rate, 700–500 hPa</dt>
                <dd className={styles.mono}>{peak.estimate.lapseRate.toFixed(1)} °C/km</dd>
              </div>
              <div>
                <dt>Temperature at 500 hPa*</dt>
                <dd className={styles.mono}>{formatTemperature(peak.estimate.temp500, units.temperature)}</dd>
              </div>
              <div>
                <dt>Wind shear, ground to 6 km*</dt>
                <dd className={styles.mono}>{formatWind(peak.estimate.shear * 3.6, units.wind)}</dd>
              </div>
              <div>
                <dt>Freezing level</dt>
                <dd className={styles.mono}>{Math.round(peak.estimate.freezingLevel)} m above sea level</dd>
              </div>
            </dl>
            <p className={styles.note}>* After SPC’s limits, which keep extreme values from dominating the index.</p>
          </details>
          {summary.missing > 0 && (
            <p className={styles.note}>
              {summary.missing} of {summary.hours} hours have no value because an ingredient was missing.
            </p>
          )}
        </>
      )}

      <div className={styles.notes}>
        <p>
          Reading it: below 1, the air does not favour hail of 5 cm or larger; above 1 it does; above 4 the
          environment is very favourable. Smaller hail can still fall at any value.
        </p>
        <p>
          The index was developed from US hail reports and has not been tested elsewhere, including southern Africa. Tempest
          computes it from model levels rather than a full sounding, and the CAPE Open-Meteo reports may not be
          the most-unstable parcel SPC uses. Follow official warnings first.{' '}
          <a href={SHARPPY_URL} target="_blank" rel="noreferrer">
            Formula (SHARPpy)
          </a>
        </p>
      </div>
      <SourceNote source={state.forecast.source} />
    </div>
  )
}
