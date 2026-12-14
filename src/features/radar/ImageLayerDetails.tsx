import { useId } from 'react'
import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { Section } from '../../components/Section'
import { ErrorState, LoadingState } from '../../components/States'
import { formatAge, formatClock, formatDay, formatFrameOffset, zoneAbbreviation } from '../../utils/time'
import { DATA_KIND_LABEL, type ImageLayer } from '../layers/layerTypes'
import { useLayers } from '../layers/layersContext'
import { Legend } from '../layers/Legend'
import { useLocationTimeZone } from '../timeline/useLocationTimeZone'
import styles from './Radar.module.css'

/** Frame, status, key and sources for an image layer (rain now, satellite). */
export function ImageLayerDetails({ layer }: { layer: ImageLayer }) {
  const { imagery, steps, timeIndex, retry, lightning, setLightning } = useLayers()
  const { units } = useUnits()
  const tz = useLocationTimeZone()
  const now = useNow()
  const switchId = useId()

  if (imagery.status === 'idle' || imagery.status === 'loading') {
    return (
      <Section heading={layer.name}>
        <LoadingState label="Loading the latest frames" />
      </Section>
    )
  }
  if (imagery.status === 'error') {
    return (
      <Section heading={layer.name}>
        <ErrorState
          title="Layer unavailable"
          message={imagery.retryAfter ? `${imagery.message} Wait about ${imagery.retryAfter} seconds.` : imagery.message}
          onRetry={retry}
        />
      </Section>
    )
  }

  const step = steps[timeIndex]
  const when = (d: Date) => `${formatDay(d, tz)} ${formatClock(d, tz, units.clock)} ${zoneAbbreviation(d, tz)}`
  const observed = imagery.frames.filter((f) => f.kind === 'observed')
  const nowcast = imagery.frames.filter((f) => f.kind === 'nowcast')
  const rain = layer.product === 'rain'

  return (
    <>
      <Section heading={layer.name}>
        <dl className={styles.facts}>
          <div>
            <dt>Frame</dt>
            <dd className={styles.mono}>{step ? when(step.time) : '—'}</dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd>
              {step ? `${DATA_KIND_LABEL[step.kind]} · ${formatFrameOffset(step.time, now)}` : '—'}
            </dd>
          </div>
        </dl>
        {imagery.refreshError && (
          <p className={styles.small} role="status">
            Could not refresh: {imagery.refreshError} Showing frames retrieved {formatAge(imagery.retrievedAt, now)}.
          </p>
        )}
        {rain && (
          <div className={styles.layer}>
            <label htmlFor={switchId} className={styles.layerName}>
              Lightning strikes
            </label>
            <span className={styles.status} id={`${switchId}-status`}>
              Cream dots
            </span>
            <input
              id={switchId}
              type="checkbox"
              role="switch"
              className={styles.switch}
              checked={lightning}
              onChange={(e) => setLightning(e.target.checked)}
              aria-describedby={`${switchId}-status`}
            />
          </div>
        )}
        {layer.scale && layer.quantity && (
          <>
            <p className={styles.small}>Approximate rain rate:</p>
            <Legend layer={{ name: layer.name, scale: layer.scale, quantity: layer.quantity }} noData={false} />
          </>
        )}
      </Section>
      <Section heading="What this shows">
        <p className={styles.small}>{layer.valueNote}</p>
        {rain ? (
          <>
            <p className={styles.small}>
              The satellite estimate comes from cloud-top temperature, not from radar: it can miss shallow
              rain, overstate rain under thick high cloud, and cannot tell hail from heavy rain. Where it has
              gaps, LibreWXR fills in ECMWF model values.
            </p>
            <p className={styles.small}>
              Observed frames: {observed.length > 0 ? `${when(observed[0].time)} to ${formatClock(observed.at(-1)!.time, tz, units.clock)}` : 'none'}.
              {nowcast.length > 0 &&
                ` Nowcast to ${formatClock(nowcast.at(-1)!.time, tz, units.clock)}: an extrapolation of recent motion blended with a model, so a forecast, not an observation.`}
            </p>
            {lightning && (
              <p className={styles.small}>
                Lightning dots are flashes detected from space (Meteosat-12 over Africa and Europe, GOES over
                the Americas), drawn on the frame they happened in. They arrive about 20 to 30 minutes late.
              </p>
            )}
          </>
        ) : (
          <p className={styles.small}>
            Frames: {observed.length > 0 ? `${when(observed[0].time)} to ${formatClock(observed.at(-1)!.time, tz, units.clock)}, hourly` : 'none'}.
          </p>
        )}
        <p className={styles.small}>
          Not for safety decisions: follow your national weather service’s warnings.
        </p>
        <p className={styles.source}>
          Data via{' '}
          <a href={layer.source.url} target="_blank" rel="noreferrer">
            LibreWXR
          </a>{' '}
          (
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            CC BY 4.0
          </a>
          ){rain ? ', from NOAA Enterprise Rain Rate (RRQPE) and national radar composites' : ', from NOAA GMGSI'} ·
          retrieved {formatAge(imagery.retrievedAt, now)} · a free public service with no uptime guarantee
        </p>
      </Section>
    </>
  )
}
