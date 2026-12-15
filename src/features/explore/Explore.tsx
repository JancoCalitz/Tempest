import { useForecast } from '../../app/forecastContext'
import { useNow } from '../../app/useNow'
import { useSelection } from '../../app/selectionContext'
import { useUnits } from '../../app/unitsContext'
import { Button } from '../../components/Button'
import { Section } from '../../components/Section'
import { EmptyState } from '../../components/States'
import { formatLatLon } from '../../utils/geo'
import { formatTemperature } from '../../utils/units'
import { OfficialWarnings } from '../alerts/OfficialWarnings'
import { SavedPlacesList } from '../places/SavedPlacesList'
import { SaveToggle } from '../places/SaveToggle'
import { ShareLink } from '../places/ShareLink'
import { placeLabel, placeSubtitle } from '../search/place'
import { AboutPrivacy } from '../settings/AboutPrivacy'
import { GlobeQualitySetting } from '../settings/GlobeQualitySetting'
import { UnitsSettings } from '../settings/UnitsSettings'
import { DailyList } from '../weather/DailyList'
import { HourlyStrip } from '../weather/HourlyStrip'
import { NowHero } from '../weather/NowHero'
import { SourceNote } from '../weather/SourceNote'
import { WeatherStatus } from '../weather/WeatherStatus'
import styles from './Explore.module.css'

export function ExplorePanel() {
  const { selected, clear } = useSelection()
  const { state } = useForecast()
  const now = useNow()
  return (
    <>
      <Section>
        {selected ? (
          <div className={styles.selection}>
            {selected.name ? (
              <div className={styles.place}>
                <h3 className={styles.placeName}>{selected.name}</h3>
                {placeSubtitle(selected) && <p className={styles.subtitle}>{placeSubtitle(selected)}</p>}
                <p className={styles.smallCoords}>{formatLatLon(selected)}</p>
              </div>
            ) : (
              <>
                <h3 className={styles.heading}>Selected point</h3>
                <p className={styles.coords}>{formatLatLon(selected)}</p>
              </>
            )}
            <div className={styles.actions}>
              <SaveToggle place={selected} />
              <ShareLink place={selected} />
              <Button size="sm" variant="quiet" onClick={clear}>
                Clear selection
              </Button>
            </div>
          </div>
        ) : (
          <EmptyState title="No location selected">
            Search for a place, or select a point on the globe, to see its current conditions and the
            next 48 hours.
          </EmptyState>
        )}
      </Section>
      {selected && (
        <Section heading="Official warnings">
          <OfficialWarnings
            place={selected}
            timeZone={state.status === 'ready' ? state.forecast.timezone : undefined}
          />
        </Section>
      )}
      {selected && (
        <WeatherStatus wrap={(node) => <Section heading="Now">{node}</Section>}>
          {(forecast) => (
            <>
              <Section heading="Now">
                <NowHero forecast={forecast} now={now} compact />
              </Section>
              <Section heading="Next 24 hours">
                <HourlyStrip forecast={forecast} hours={24} />
              </Section>
              <Section heading="Next 7 days">
                <DailyList forecast={forecast} days={forecast.daily.slice(0, 7)} />
                <a className={styles.more} href="#/forecasts">
                  Full forecast, hourly and 16 days
                </a>
                <SourceNote source={forecast.source} />
              </Section>
            </>
          )}
        </WeatherStatus>
      )}
      <Section heading="Saved places">
        <SavedPlacesList />
      </Section>
      <Section heading="Units">
        <UnitsSettings />
      </Section>
      <Section heading="Display">
        <GlobeQualitySetting />
      </Section>
      <Section heading="About and privacy">
        <AboutPrivacy />
      </Section>
    </>
  )
}

/** Compact readout for the collapsed mobile sheet: place and current temperature. */
export function ExploreSummary() {
  const { selected } = useSelection()
  const { state } = useForecast()
  const { units } = useUnits()
  if (!selected) return null
  const label = placeLabel(selected, 1)
  return state.status === 'ready'
    ? `${label} · ${formatTemperature(state.forecast.current.temperature, units.temperature)}`
    : label
}
