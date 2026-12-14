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
import { LAYERS } from '../layers/layerCatalog'
import { DATA_KIND_LABEL, type GridLayer, type ImageLayer } from '../layers/layerTypes'
import { OPACITY_MIN, useLayers } from '../layers/layersContext'
import { Legend } from '../layers/Legend'
import { sampleAt } from '../layers/overlay'
import { placeLabel } from '../search/place'
import { useLocationTimeZone } from '../timeline/useLocationTimeZone'
import { SourceNote } from '../weather/SourceNote'
import { ImageLayerDetails } from './ImageLayerDetails'
import { WarningAreas } from './WarningAreas'
import styles from './Radar.module.css'

const CHOOSABLE = LAYERS.filter((l): l is GridLayer | ImageLayer => l.status !== 'planned')

export function RadarPanel() {
  const { active, image } = useLayers()
  return (
    <>
      <LayerChoice />
      {image && <ImageLayerDetails layer={image} />}
      {active && <ActiveLayer layer={active} />}
      <WarningAreas />
    </>
  )
}

/** Mobile sheet peek: what is on the globe right now. */
export function RadarSummary() {
  const { active, image } = useLayers()
  const layer = image ?? active
  return layer ? `${layer.name} · ${DATA_KIND_LABEL[layer.kind]}` : 'No layer on'
}

function LayerChoice() {
  const { selectedId, setActive, opacity, setOpacity } = useLayers()
  const name = useId()
  const opacityId = useId()
  const options: { id: string | null; label: string; kind?: string }[] = [
    { id: null, label: 'Off' },
    ...CHOOSABLE.map((l) => ({ id: l.id, label: l.name, kind: l.kind === 'observation' ? 'Observed' : 'Forecast' })),
  ]
  const percent = Math.round(opacity * 100)
  return (
    <Section heading="Layer on the globe">
      <fieldset className={styles.choices}>
        <legend className="visually-hidden">Layer shown on the globe</legend>
        {options.map((o) => (
          <label key={o.id ?? 'off'} className={styles.choice}>
            <input
              type="radio"
              name={name}
              className={styles.radio}
              checked={selectedId === o.id}
              onChange={() => setActive(o.id)}
              aria-describedby={o.kind ? `${name}-${o.id}` : undefined}
            />
            <span className={styles.choiceName}>{o.label}</span>
            {o.kind && (
              // Hidden from the name, still read as the radio's description.
              <span id={`${name}-${o.id}`} className={styles.choiceKind} aria-hidden="true">
                {o.kind}
              </span>
            )}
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
          disabled={!selectedId}
          onChange={(e) => setOpacity(Number(e.target.value) / 100)}
          aria-valuetext={`${percent}%`}
        />
        <output htmlFor={opacityId} className={styles.value}>
          {selectedId ? `${percent}%` : NO_DATA}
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
          : layer.quantity === 'index'
            ? value.toFixed(1)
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
        {layer.caveat && <p className={styles.small}>{layer.caveat}</p>}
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
