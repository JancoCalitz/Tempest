import { useId, type ChangeEvent } from 'react'
import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { useSelection } from '../../app/selectionContext'
import { Button } from '../../components/Button'
import { PauseIcon, PlayIcon, StepBackIcon, StepForwardIcon } from '../../components/icons'
import { dayKey, formatFrameOffset, formatClock, formatDay, formatHour, formatLead, zoneAbbreviation } from '../../utils/time'
import { DATA_KIND_LABEL } from '../layers/layerTypes'
import { PLAYBACK_SPEEDS, useLayers, type PlaybackSpeed } from '../layers/layersContext'
import { useLocationTimeZone } from './useLocationTimeZone'
import styles from './TimelineBar.module.css'

/**
 * Time control for the chosen layer: forecast hours, or image frames. With nothing loaded every
 * control is disabled and the readout says why, rather than drawing a
 * made-up time axis.
 */
export function TimelineBar() {
  const { active, image, grid, imagery, steps, timeIndex, setTimeIndex, playing, setPlaying, speed, setSpeed } = useLayers()
  const { selected } = useSelection()
  const { units } = useUnits()
  const tz = useLocationTimeZone()
  const now = useNow()
  const speedId = useId()

  const count = steps.length
  const step = count > 0 ? steps[timeIndex] : null
  const valid = step?.time ?? null
  // Image frames are 10 minutes apart, so they need the minutes; forecast hours don't.
  const clock = (d: Date) => (image ? formatClock(d, tz, units.clock) : formatHour(d, tz, units.clock))
  const label = valid ? `${formatDay(valid, tz)} ${clock(valid)} ${zoneAbbreviation(valid, tz)}` : null
  const unit = image ? 'frame' : 'hour'

  let note: string
  if (!active && !image) note = 'No layer on. Choose one under Layers.'
  else if (image) {
    if (imagery.status === 'error') note = 'Layer data unavailable'
    else if (imagery.status !== 'ready') note = 'Loading frames…'
    else note = `${DATA_KIND_LABEL[step?.kind ?? 'observation']} · ${valid ? formatFrameOffset(valid, now) : ''}`
  } else if (!selected) note = 'Select a place to load the layer'
  else if (grid.status === 'loading') note = 'Loading forecast grid…'
  else if (grid.status === 'error') note = 'Layer data unavailable'
  else note = `${DATA_KIND_LABEL[step?.kind ?? 'model-forecast']} · ${valid ? formatLead(valid, now) : ''}`

  const onRange = (e: ChangeEvent<HTMLInputElement>) => {
    setPlaying(false)
    setTimeIndex(Number(e.target.value))
  }
  const move = (delta: number) => {
    setPlaying(false)
    setTimeIndex(timeIndex + delta)
  }

  return (
    <section className={styles.bar} aria-label="Timeline">
      <div className={styles.controls}>
        <Button variant="quiet" size="sm" icon disabled={count === 0 || timeIndex === 0} aria-label={`Previous ${unit}`} onClick={() => move(-1)}>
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
          disabled={count === 0 || timeIndex >= count - 1}
          aria-label={`Next ${unit}`}
          onClick={() => move(1)}
        >
          <StepForwardIcon />
        </Button>
      </div>

      <div className={styles.track}>
        {count > 0 ? (
          <>
            <input
              type="range"
              className={styles.range}
              min={0}
              max={count - 1}
              step={1}
              value={timeIndex}
              onChange={onRange}
              aria-label={image ? 'Frame time' : 'Valid time'}
              aria-valuetext={label ?? undefined}
            />
            <DayTicks times={steps.map((s) => s.time)} timeZone={tz} />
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
              {image ? `${s} fr/s` : `${s} h/s`}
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
function DayTicks({ times, timeZone }: { times: Date[]; timeZone: string }) {
  const last = times.length - 1
  if (last < 1) return null
  const ticks = times.flatMap((t, i) => {
    if (i === 0 || dayKey(t, timeZone) === dayKey(times[i - 1], timeZone)) return []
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
