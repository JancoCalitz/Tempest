import { EmptyState } from '../../components/States'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import { Section } from '../../components/Section'
import { Graticule } from './Graticule'

export function ExploreWorkspace() {
  return (
    <WorkspaceMessage figure={<Graticule />}>
      <EmptyState title="Globe not connected">
        The interactive 3D Earth is not part of this build yet. Once it is, you will rotate and zoom it
        here and pick any point to inspect its weather.
      </EmptyState>
    </WorkspaceMessage>
  )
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
