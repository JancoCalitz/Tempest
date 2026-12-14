import { EmptyState } from '../../components/States'
import { Section } from '../../components/Section'
import { GlobeView } from '../globe/GlobeView'

export function ExploreWorkspace() {
  return <GlobeView />
}

export function ExplorePanel() {
  return (
    <>
      <Section>
        <EmptyState title="No location selected">
          Search for a place, or select a point on the globe, to see its current conditions and the next
          48 hours.
        </EmptyState>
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
