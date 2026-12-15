import { useMemo, useState } from 'react'
import type { ForecastState } from '../../app/forecastContext'
import { useSavedPlaces } from '../../app/savedPlacesContext'
import { placeKey } from '../../app/savedPlacesStorage'
import { useUnits } from '../../app/unitsContext'
import { Button } from '../../components/Button'
import { Segmented } from '../../components/Segmented'
import { EmptyState } from '../../components/States'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import type { Place } from '../../types/weather'
import { ChartFrame } from '../charts/ChartFrame'
import { placeLabel } from '../search/place'
import { SourceNote } from '../weather/SourceNote'
import {
  COMPARE_DAYS,
  COMPARE_VARIABLES,
  MAX_COMPARED,
  SERIES,
  buildComparison,
  type CompareVariable,
  type ComparedPlace,
} from './compareCharts'
import { PickerStatus, PlacePicker } from './PlacePicker'
import { useForecasts } from './useForecasts'
import styles from './Compare.module.css'
import { scrollRegion } from '../../components/scrollRegion'

/** Side-by-side daily forecasts for up to three saved places. */
export function CompareView() {
  const { places } = useSavedPlaces()

  if (places.length < 2) {
    return (
      <WorkspaceMessage belowControls>
        <EmptyState title="Save two places to compare">
          <p>
            Select a location and choose “Save place”, on Explore or here under “This place”. With two or
            more saved, their next {COMPARE_DAYS} days appear side by side.
          </p>
          <p>
            {places.length === 1 ? `Saved so far: ${placeLabel(places[0])}.` : 'Nothing saved yet.'}
          </p>
        </EmptyState>
      </WorkspaceMessage>
    )
  }
  return <Comparison places={places} />
}

function Comparison({ places }: { places: Place[] }) {
  const { units } = useUnits()
  const [chosen, setChosen] = useState<string[]>(() => places.slice(0, MAX_COMPARED).map(placeKey))
  const [variable, setVariable] = useState<CompareVariable>('high')
  const [attempt, setAttempt] = useState(0)

  // In saved-list order; choices for places removed since are simply ignored.
  const compared = useMemo(() => places.filter((p) => chosen.includes(placeKey(p))), [places, chosen])
  const active = compared.map(placeKey)
  const states = useForecasts(compared, attempt)

  const ready = useMemo(
    () =>
      compared.flatMap((p): ComparedPlace[] => {
        const s = states.get(placeKey(p))
        return s?.status === 'ready' ? [{ key: placeKey(p), label: placeLabel(p), forecast: s.forecast }] : []
      }),
    [compared, states],
  )
  const comparison = useMemo(
    () => (ready.length ? buildComparison(variable, ready, units) : null),
    [variable, ready, units],
  )
  const failed = compared.filter((p) => states.get(placeKey(p))?.status === 'error')
  const loading = compared.some((p) => states.get(placeKey(p))?.status === 'loading')

  const toggle = (key: string) =>
    setChosen((c) => (c.includes(key) ? c.filter((k) => k !== key) : [...c.filter((k) => active.includes(k)), key]))

  return (
    <div className={styles.compare}>
      <PlacePicker
        legend="Places to compare"
        places={places}
        active={active}
        max={MAX_COMPARED}
        onToggle={toggle}
        series={SERIES}
        status={(key) => <PlaceStatus state={states.get(key)} />}
      />

      {compared.length < 2 ? (
        <p className={styles.note}>Choose at least two places.</p>
      ) : (
        <>
          <div className={styles.head}>
            <Segmented label="Variable to compare" options={COMPARE_VARIABLES} value={variable} onChange={setVariable} />
          </div>
          {failed.length > 0 && (
            <div className={styles.problem} role="alert">
              <p>
                No forecast for {failed.map(placeLabel).join(', ')}.{' '}
                {(() => {
                  const s = states.get(placeKey(failed[0]))
                  return s?.status === 'error' ? s.message : ''
                })()}
              </p>
              <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </Button>
            </div>
          )}
          {comparison && (
            <>
              <ChartFrame
                title={comparison.title}
                description={comparison.description}
                option={comparison.option}
                legend={comparison.legend}
                height={240}
              />
              <div className={styles.scroll} {...scrollRegion(`${comparison.title} table`)}>
                <table className={styles.table}>
                  <caption className="visually-hidden">{comparison.title}, by place and day</caption>
                  <thead>
                    <tr>
                      <th scope="col">Place</th>
                      {comparison.days.map((d) => (
                        <th key={d} scope="col">
                          {d}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.rows.map((r) => (
                      <tr key={r.key}>
                        <th scope="row">{r.label}</th>
                        {r.values.map((v, i) => (
                          <td key={i}>{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {loading && <p className={styles.note}>Loading forecasts…</p>}
          <p className={styles.note}>
            Days are each place’s own local calendar days, so “Today” starts at local midnight in each
            place. Values are model forecasts for each place’s grid point.
          </p>
          {ready[0] && <SourceNote source={ready[0].forecast.source} />}
        </>
      )}
    </div>
  )
}

function PlaceStatus({ state }: { state?: ForecastState }) {
  if (!state) return null
  if (state.status === 'loading') return <PickerStatus>Loading…</PickerStatus>
  if (state.status === 'error') return <PickerStatus error>Unavailable</PickerStatus>
  return null
}
