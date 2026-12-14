import { useSelection } from '../../app/selectionContext'
import { Button } from '../../components/Button'
import { Section } from '../../components/Section'
import { EmptyState } from '../../components/States'
import { formatLatLon } from '../../utils/geo'
import { GlobeView } from '../globe/GlobeView'
import styles from './Explore.module.css'

export function ExploreWorkspace() {
  return <GlobeView />
}

export function ExplorePanel() {
  const { selected, clear } = useSelection()
  return (
    <>
      <Section>
        {selected ? (
          <div className={styles.selection}>
            <h3 className={styles.heading}>Selected point</h3>
            <p className={styles.coords}>{formatLatLon(selected)}</p>
            <p className="muted">
              Current conditions and the forecast for this point will appear here once live weather
              is connected.
            </p>
            <div>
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
      <Section heading="Saved places">
        <p className="muted">
          Nothing saved. Places you save are kept in this browser only and are not synced between
          devices.
        </p>
      </Section>
    </>
  )
}

/** Compact selection readout for the collapsed mobile sheet. */
export function ExploreSummary() {
  const { selected } = useSelection()
  return selected ? formatLatLon(selected, 1) : null
}
