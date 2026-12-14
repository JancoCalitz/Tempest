import { useId, type ChangeEvent } from 'react'
import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { useSelection } from '../../app/selectionContext'
import { Button } from '../../components/Button'
import { PauseIcon, PlayIcon, StepBackIcon, StepForwardIcon } from '../../components/icons'
import type { GridField } from '../../types/weather'
import { dayKey, formatDay, formatHour, formatLead, zoneAbbreviation } from '../../utils/time'
import { DATA_KIND_LABEL } from '../layers/layerTypes'
import { PLAYBACK_SPEEDS, useLayers, type PlaybackSpeed } from '../layers/layersContext'
import { useLocationTimeZone } from './useLocationTimeZone'
import styles from './TimelineBar.module.css'

/**
 * Valid-time control for the active forecast layer. With nothing loaded every
 * control is disabled and the readout says why, rather than drawing a
 * made-up time axis.
 */
export function TimelineBar() {
  const { active, grid, timeIndex, setTimeIndex, playing, setPlaying, speed, setSpeed } = useLayers()
  const { selected } = useSelection()
  const { units } = useUnits()
  const tz = useLocationTimeZone()
  const now = useNow()
  const speedId = useId()

  const field = grid.status === 'ready' ? grid.field : null
  const count = field?.times.length ?? 0
  const valid = field ? field.times[timeIndex] : null
  const label = valid
    ? `${formatDay(valid, tz)} ${formatHour(valid, tz, units.clock)} ${zoneAbbreviation(valid, tz)}`
    : null

  let note: string
  if (!active) note = 'No layer on. Choose one under Layers.'
  else if (!selected) note = 'Select a place to load the layer'
  else if (grid.status === 'loading') note = 'Loading forecast grid…'
  else if (grid.status === 'error') note = 'Layer data unavailable'
  else note = `${DATA_KIND_LABEL[active.kind]} · ${valid ? formatLead(valid, now) : ''}`

  const onRange = (e: ChangeEvent<HTMLInputElement>) => {
    setPlaying(false)
    setTimeIndex(Number(e.target.value))
  }
  const step = (delta: number) => {
    setPlaying(false)
    setTimeIndex(timeIndex + delta)
  }

  return (
    <section className={styles.bar} aria-label="Timeline">
      <div className={styles.controls}>
        <Button variant="quiet" size="sm" icon disabled={!field || timeIndex === 0} aria-label="Previous hour" onClick={() => step(-1)}>
          <StepBackIcon />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon
          disabled={count < 2}
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </Button>
        <Button
          variant="quiet"
          size="sm"
          icon
          disabled={!field || timeIndex >= count - 1}
          aria-label="Next hour"
          onClick={() => step(1)}
        >
          <StepForwardIcon />
        </Button>
      </div>

      <div className={styles.track}>
        {field ? (
          <>
            <input
              type="range"
              className={styles.range}
              min={0}
              max={count - 1}
              step={1}
              value={timeIndex}
              onChange={onRange}
              aria-label="Valid time"
              aria-valuetext={label ?? undefined}
            />
            <DayTicks field={field} timeZone={tz} />
          </>
        ) : (
          <span className={styles.rule} aria-hidden="true" />
        )}
      </div>

      <div className={styles.speed}>
        <label className="visually-hidden" htmlFor={speedId}>
          Playback speed
        </label>
        <select
          id={speedId}
          className={styles.select}
          value={speed}
          disabled={count < 2}
          onChange={(e) => setSpeed(Number(e.target.value) as PlaybackSpeed)}
        >
          {PLAYBACK_SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s} h/s
            </option>
          ))}
        </select>
      </div>

      <p className={styles.readout} aria-live="polite" aria-atomic="true">
        <span className={styles.time} data-active={valid ? 'true' : undefined}>
          {label ?? '--:--'}
        </span>
        <span className={styles.note}>{note}</span>
      </p>
    </section>
  )
}

/** Marks where each local day starts along the track, so the axis has landmarks. */
function DayTicks({ field, timeZone }: { field: GridField; timeZone: string }) {
  const last = field.times.length - 1
  if (last < 1) return null
  const ticks = field.times.flatMap((t, i) => {
    if (i === 0 || dayKey(t, timeZone) === dayKey(field.times[i - 1], timeZone)) return []
    return [{ i, label: formatDay(t, timeZone).split(' ')[0] }]
  })
  return (
    <div className={styles.ticks} aria-hidden="true">
      {ticks.map((t) => (
        <span key={t.i} className={styles.tick} style={{ left: `${(t.i / last) * 100}%` }}>
          {t.label}
        </span>
      ))}
    </div>
  )
}
