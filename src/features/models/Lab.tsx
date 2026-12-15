import { useMemo, useState } from 'react'
import { placeKey } from '../../app/savedPlacesStorage'
import { useSelection } from '../../app/selectionContext'
import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { Disclosure } from '../../components/Disclosure'
import { Segmented } from '../../components/Segmented'
import { EmptyState, ErrorState, LoadingState } from '../../components/States'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import { MODELS, isRunStale } from '../../services/openMeteo'
import type { ModelId, ModelRun } from '../../types/models'
import type { Place } from '../../types/weather'
import { formatLatLon } from '../../utils/geo'
import { formatClock, formatDay, formatHour } from '../../utils/time'
import { NO_DATA } from '../../utils/units'
import { ChartFrame } from '../charts/ChartFrame'
import { SERIES } from '../compare/compareCharts'
import { placeLabel, placeSubtitle } from '../search/place'
import { SourceNote } from '../weather/SourceNote'
import {
  MAX_MODELS,
  MODEL_CHART_HEIGHT,
  MODEL_VARIABLES,
  buildModelComparison,
  type ModelVariable,
  type SelectedModel,
} from './modelCharts'
import { useModelForecast, useModelRuns, type Loadable } from './useModelData'
import styles from './Lab.module.css'
import { scrollRegion } from '../../components/scrollRegion'

/** Global models side by side for the selected place. */
export function LabWorkspace() {
  const { selected } = useSelection()
  if (!selected) {
    return (
      <WorkspaceMessage>
        <EmptyState level={2} title="Choose a location">
          <p>
            Search for a place above, or select a point on the Explore globe. The Lab then shows up to
            three global forecast models for it, each with its run time and range.
          </p>
          <p>Where models disagree, it is shown as disagreement, not as a probability.</p>
        </EmptyState>
      </WorkspaceMessage>
    )
  }
  // key: a new place starts from a clean request state.
  return <ModelLab key={placeKey(selected)} place={selected} />
}

const DEFAULT_SLOTS: (ModelId | null)[] = ['ecmwf', 'gfs', 'icon']

/** "00:00 UTC Mon 14 Dec": model cycles are named in UTC everywhere. */
function utc(date: Date | null): string {
  return date ? `${formatClock(date, 'UTC', '24h')} UTC ${formatDay(date, 'UTC')}` : NO_DATA
}

function hours(h: number | null): string {
  return h === null ? NO_DATA : h === 1 ? 'hourly' : `${h}-hourly`
}

function ModelLab({ place }: { place: Place }) {
  const { units } = useUnits()
  const now = useNow()
  const [attempt, setAttempt] = useState(0)
  const [slots, setSlots] = useState(DEFAULT_SLOTS)
  const [variable, setVariable] = useState<ModelVariable>('temperature')
  const state = useModelForecast(place, attempt)
  const runs = useModelRuns(attempt)

  const selected = useMemo(
    () =>
      slots.flatMap((id, slot): SelectedModel[] => {
        const info = MODELS.find((m) => m.id === id)
        return info ? [{ info, slot }] : []
      }),
    [slots],
  )
  const comparison = useMemo(
    () =>
      state.status === 'ready' && selected.length
        ? buildModelComparison(variable, state.value, selected, units, now)
        : null,
    [state, selected, variable, units, now],
  )

  // Fixed slots: switching one model off frees its colour without repainting the rest.
  const toggle = (id: ModelId) =>
    setSlots((s) => {
      const at = s.indexOf(id)
      if (at >= 0) return s.map((x, i) => (i === at ? null : x))
      const free = s.indexOf(null)
      return free >= 0 ? s.map((x, i) => (i === free ? id : x)) : s
    })
  const full = selected.length >= MAX_MODELS
  const forecast = state.status === 'ready' ? state.value : null

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h2 className={styles.title}>{placeLabel(place)}</h2>
        <p className={styles.subtitle}>
          {placeSubtitle(place) ? `${placeSubtitle(place)} · ` : ''}
          next 7 days
          {forecast && ` · times local (${forecast.timezoneAbbreviation})`}
        </p>
      </header>

      <Card
        heading="Forecasts by model"
        actions={<Segmented label="Variable" options={MODEL_VARIABLES} value={variable} onChange={setVariable} />}
      >
        {state.status === 'loading' && <LoadingState label="Loading model forecasts" />}
        {state.status === 'error' && (
          <ErrorState
            title="Model forecasts unavailable"
            message={state.retryAfter ? `${state.message} Wait about ${state.retryAfter} seconds.` : state.message}
            onRetry={() => setAttempt((n) => n + 1)}
          />
        )}
        {forecast && !selected.length && <p className={styles.note}>Choose at least one model below.</p>}
        {comparison && forecast && (
          <>
            <ChartFrame
              title={comparison.title}
              description={comparison.description}
              option={comparison.option}
              legend={comparison.legend}
              height={MODEL_CHART_HEIGHT}
            />
            {selected.length === 1 && (
              <p className={styles.note}>Add a second model to see where they disagree.</p>
            )}
            {comparison.endings.map((e) => (
              <p key={e.id} className={styles.note}>
                {e.label} forecasts until {formatDay(e.ends, forecast.timezone)}{' '}
                {formatHour(e.ends, forecast.timezone, units.clock)}; after that it has no values, and
                no gap is measured.
              </p>
            ))}
            {selected.length > 1 && (
              <p className={styles.lead}>
                Where the models sit close together, they agree; where they spread apart, the forecast is less
                certain. The gap between them is not a probability.
              </p>
            )}
            <Disclosure summary={<>Table: {comparison.summaryTitle.toLowerCase()} by model</>}>
              <p className={styles.note}>
                Local calendar days. {NO_DATA} means the model does not cover the whole day.
              </p>
              <div className={styles.scroll} {...scrollRegion('Daily model table')}>
                <table className={styles.table}>
                  <caption className={styles.caption}>
                    {comparison.summaryTitle} ({comparison.unit})
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Model</th>
                      {comparison.days.map((d) => (
                        <th key={d} scope="col" className={styles.num}>
                          {d}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.rows.map((r) => (
                      <tr key={r.id}>
                        <th scope="row">{r.label}</th>
                        {r.values.map((v, i) => (
                          <td key={i} className={styles.num}>
                            {v}
                          </td>
                        ))}
                      </tr>
                    ))}
                    {selected.length > 1 && (
                      <tr className={styles.gapRow}>
                        <th scope="row">{comparison.gapTitle}</th>
                        {comparison.gaps.map((g, i) => (
                          <td key={i} className={styles.num}>
                            {g}
                          </td>
                        ))}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Disclosure>
            <p className={styles.note}>
              Each model’s nearest grid cell to {formatLatLon({ lat: forecast.gridLat, lon: forecast.gridLon })}. Cells
              differ in size between models.
            </p>
          </>
        )}
        <Explainer runs={runs} />
      </Card>

      <Card heading="Models to compare" qualifier={`up to ${MAX_MODELS}`}>
        <fieldset className={styles.picker}>
          <legend className="visually-hidden">Models to compare, up to {MAX_MODELS}</legend>
          <ul className={styles.models}>
            {MODELS.map((m) => {
              const slot = slots.indexOf(m.id)
              const checked = slot >= 0
              const series = checked ? SERIES[slot] : null
              return (
                <li key={m.id}>
                  <label className={styles.model}>
                    <input type="checkbox" checked={checked} disabled={!checked && full} onChange={() => toggle(m.id)} />
                    <span
                      className={styles.swatch}
                      data-line={series?.line}
                      style={series ? { ['--swatch' as string]: series.color } : undefined}
                      aria-hidden="true"
                    />
                    <span className={styles.name}>{m.name}</span>
                    <span className={styles.sub}>
                      {m.centre} · {m.grid} grid
                    </span>
                    <RunStatus run={runs.get(m.id)} now={now} />
                  </label>
                </li>
              )
            })}
          </ul>
        </fieldset>
        <RunsTable runs={runs} now={now} onRetry={() => setAttempt((n) => n + 1)} />
      </Card>

      {forecast && <SourceNote source={forecast.source} />}
    </div>
  )
}

function RunStatus({ run, now }: { run?: Loadable<ModelRun>; now: Date }) {
  if (!run || run.status === 'loading') return <span className={styles.run}>Run time loading…</span>
  if (run.status === 'error' || !run.value.initialised) return <span className={styles.run}>Run time not reported</span>
  const stale = isRunStale(run.value, now)
  return (
    <span className={styles.run} data-stale={stale || undefined}>
      {stale ? 'Out of date: ' : ''}run {utc(run.value.initialised)}
    </span>
  )
}

function RunsTable({
  runs,
  now,
  onRetry,
}: {
  runs: Map<ModelId, Loadable<ModelRun>>
  now: Date
  onRetry: () => void
}) {
  const failed = [...runs.values()].some((r) => r.status === 'error')
  return (
    <>
      {failed && (
        <div className={styles.problem} role="alert">
          <p>Some run times could not be loaded. Their forecasts may still show above.</p>
          <Button size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
      <Disclosure summary="All model runs: grid, run times and range">
        <p className={styles.note}>
          A run is one forecast started from the observations at its initialisation time. Run times are in
          UTC; each run becomes available a few hours after it starts.
        </p>
        <div className={styles.scroll} {...scrollRegion('Model runs table')}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col">Centre</th>
                <th scope="col">Grid</th>
                <th scope="col">Latest run</th>
                <th scope="col">Available from</th>
                <th scope="col">New run every</th>
                <th scope="col">Output step</th>
                <th scope="col">Forecast reaches</th>
              </tr>
            </thead>
            <tbody>
              {MODELS.map((m) => {
                const r = runs.get(m.id)
                const run = r?.status === 'ready' ? r.value : null
                const missing = r?.status === 'loading' ? 'Loading…' : NO_DATA
                const stale = run ? isRunStale(run, now) : false
                return (
                  <tr key={m.id}>
                    <th scope="row">{m.name}</th>
                    <td>{m.centre}</td>
                    <td>{m.grid}</td>
                    <td className={styles.mono} data-stale={stale || undefined}>
                      {run ? utc(run.initialised) : missing}
                      {stale && ' (out of date)'}
                    </td>
                    <td className={styles.mono}>{run ? utc(run.available) : missing}</td>
                    <td>{run?.updateHours ? `${run.updateHours} hours` : missing}</td>
                    <td>{run ? hours(run.stepHours) : missing}</td>
                    <td className={styles.mono}>{run ? utc(run.dataEnd) : missing}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Disclosure>
    </>
  )
}

function Explainer({ runs }: { runs: Map<ModelId, Loadable<ModelRun>> }) {
  const coarse = MODELS.flatMap((m) => {
    const r = runs.get(m.id)
    return r?.status === 'ready' && r.value.stepHours !== null && r.value.stepHours > 1
      ? [`${m.name} every ${r.value.stepHours} hours`]
      : []
  })
  return (
    <Disclosure summary="How to read model differences">
      <div className={styles.prose}>
        <p>
          Each line is a single deterministic run: one forecast from one starting state. Where the lines sit
          close together, the models agree; where they spread apart, small differences in the starting
          observations or in how each model represents the atmosphere have grown.
        </p>
        <p>
          The shaded range is the gap between the highest and lowest of the models you chose. It is not a
          probability or a confidence interval. Three models are too few to estimate one, and they share
          observations and methods, so they can agree and still all be wrong.
        </p>
        <p>
          Grid spacing matters. A 55 km cell smooths out mountains, coastlines and showers that a 10 km cell
          can resolve, so the models can differ even when they agree about the weather pattern.
        </p>
        {coarse.length > 0 && (
          <p>
            Some models publish fewer time steps ({coarse.join(', ')}). Open-Meteo interpolates the hours in
            between, so short peaks can be smoothed out.
          </p>
        )}
      </div>
    </Disclosure>
  )
}
