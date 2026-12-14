import { useId } from 'react'
import { useSelection } from '../../app/selectionContext'
import { useUnits } from '../../app/unitsContext'
import { Section } from '../../components/Section'
import { EmptyState, ErrorState, LoadingState } from '../../components/States'
import type { GridField } from '../../types/weather'
import { formatLatLon } from '../../utils/geo'
import { formatDay, formatHour, zoneAbbreviation } from '../../utils/time'
import { NO_DATA, formatPercent, formatPrecipitation, formatTemperature } from '../../utils/units'
import { GRID_SIZE, GRID_SPACING } from '../../services/openMeteo'
import { GRID_LAYERS, LAYERS } from '../layers/layerCatalog'
import { DATA_KIND_LABEL, type GridLayer, type PlannedLayer } from '../layers/layerTypes'
import { OPACITY_MIN, useLayers } from '../layers/layersContext'
import { Legend } from '../layers/Legend'
import { sampleAt } from '../layers/overlay'
import { placeLabel } from '../search/place'
import { useLocationTimeZone } from '../timeline/useLocationTimeZone'
import { SourceNote } from '../weather/SourceNote'
import styles from './Radar.module.css'

const PLANNED = LAYERS.filter((l): l is PlannedLayer => l.status === 'planned')

export function RadarPanel() {
  const { active } = useLayers()
  return (
    <>
      <LayerChoice />
      {active && <ActiveLayer layer={active} />}
      <Section heading={DATA_KIND_LABEL.observation}>
        <ul className={styles.layers}>
          {PLANNED.map((layer) => (
            <PlannedRow key={layer.id} layer={layer} />
          ))}
        </ul>
        <p className={styles.small}>
          Observed radar and satellite imagery need a provider with suitable coverage and terms. Model
          forecasts above are never shown as radar.
        </p>
      </Section>
    </>
  )
}

/** Mobile sheet peek: what is on the globe right now. */
export function RadarSummary() {
  const { active } = useLayers()
  return active ? `${active.name} · ${DATA_KIND_LABEL[active.kind]}` : 'No layer on'
}

function LayerChoice() {
  const { active, setActive, opacity, setOpacity } = useLayers()
  const name = useId()
  const opacityId = useId()
  const options: { id: string | null; label: string }[] = [
    { id: null, label: 'Off' },
    ...GRID_LAYERS.map((l) => ({ id: l.id, label: l.name })),
  ]
  const percent = Math.round(opacity * 100)
  return (
    <Section heading={DATA_KIND_LABEL['model-forecast']}>
      <fieldset className={styles.choices}>
        <legend className="visually-hidden">Forecast layer shown on the globe</legend>
        {options.map((o) => (
          <label key={o.id ?? 'off'} className={styles.choice}>
            <input
              type="radio"
              name={name}
              className={styles.radio}
              checked={(active?.id ?? null) === o.id}
              onChange={() => setActive(o.id)}
            />
            {o.label}
          </label>
        ))}
      </fieldset>
      <div className={styles.opacity}>
        <label htmlFor={opacityId}>Opacity</label>
        <input
          id={opacityId}
          type="range"
          className={styles.slider}
          min={OPACITY_MIN * 100}
          max={100}
          step={10}
          value={percent}
          disabled={!active}
          onChange={(e) => setOpacity(Number(e.target.value) / 100)}
          aria-valuetext={`${percent}%`}
        />
        <output htmlFor={opacityId} className={styles.value}>
          {active ? `${percent}%` : NO_DATA}
        </output>
      </div>
    </Section>
  )
}

function ActiveLayer({ layer }: { layer: GridLayer }) {
  const { grid, retry } = useLayers()
  const { selected } = useSelection()

  if (!selected) {
    return (
      <Section heading={layer.name}>
        <EmptyState title="Select a place">
          The layer covers a region around the selected place. Search for one, or select a point on
          the globe.
        </EmptyState>
      </Section>
    )
  }
  if (grid.status === 'loading' || grid.status === 'idle') {
    return (
      <Section heading={layer.name}>
        <LoadingState label="Loading the forecast grid for this region" />
      </Section>
    )
  }
  if (grid.status === 'error') {
    return (
      <Section heading={layer.name}>
        <ErrorState
          title="Layer unavailable"
          message={grid.retryAfter ? `${grid.message} Wait about ${grid.retryAfter} seconds.` : grid.message}
          onRetry={retry}
        />
      </Section>
    )
  }
  return <LayerDetails layer={layer} field={grid.field} />
}

function LayerDetails({ layer, field }: { layer: GridLayer; field: GridField }) {
  const { timeIndex } = useLayers()
  const { selected } = useSelection()
  const { units } = useUnits()
  const tz = useLocationTimeZone()
  const valid = field.times[timeIndex]
  const sample = selected ? sampleAt(field, layer, timeIndex, selected.lat, selected.lon) : null
  const value = sample?.value ?? null

  const formatted =
    value === null
      ? 'No data'
      : layer.quantity === 'temperature'
        ? formatTemperature(value, units.temperature)
        : layer.quantity === 'precipitation'
          ? formatPrecipitation(value, units.precipitation)
          : formatPercent(value)

  const span = GRID_SIZE * GRID_SPACING
  return (
    <>
      <Section heading={layer.name}>
        <dl className={styles.facts}>
          <div>
            <dt>Valid</dt>
            <dd className={styles.mono}>
              {formatDay(valid, tz)} {formatHour(valid, tz, units.clock)} {zoneAbbreviation(valid, tz)}
            </dd>
          </div>
          {sample && (
            <div>
              <dt>Grid point nearest {selected ? placeLabel(selected) : 'the selection'}</dt>
              <dd className={styles.mono}>{formatLatLon(sample.cell, 0)}</dd>
            </div>
          )}
          <div>
            <dt>Value there</dt>
            <dd className={styles.mono}>{formatted}</dd>
          </div>
        </dl>
        <p className={styles.small}>
          {layer.valueNote} A grid point can sit over sea or high ground and differ from conditions in the
          place itself; the Explore panel has the forecast for the exact location.
        </p>
        <Legend layer={layer} />
      </Section>
      <Section heading="Coverage and source">
        <p className={styles.small}>
          A {span}° × {span}° box centred on {formatLatLon(field.centre, 0)}, outlined on the globe. Each
          forecast is for one point, sampled every {GRID_SPACING}° (about 110 km), so local detail such
          as coastlines and mountains is smoothed. Between grid points the globe blends the values
          smoothly: those shapes are estimates, not detail the model provided. Nothing is drawn outside
          the box.
        </p>
        <p className={styles.small}>
          Open-Meteo picks the best available weather model for each point and does not report the
          model run time for these requests. The timeline steps through hourly valid times from the
          current hour.
        </p>
        <SourceNote source={field.source} />
      </Section>
    </>
  )
}

function PlannedRow({ layer }: { layer: PlannedLayer }) {
  const id = useId()
  return (
    <li className={styles.layer}>
      <label htmlFor={id} className={styles.layerName}>
        {layer.name}
      </label>
      <span className={styles.status} id={`${id}-status`}>
        {layer.reason}
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className={styles.switch}
        disabled
        aria-describedby={`${id}-status`}
      />
    </li>
  )
}
