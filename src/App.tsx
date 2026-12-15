import type { ReactNode } from 'react'
import type { Route } from './app/routes'
import { ForecastProvider } from './app/forecast'
import { SavedPlacesProvider } from './app/savedPlaces'
import { placeKey } from './app/savedPlacesStorage'
import { SelectionProvider } from './app/selection'
import { useSelection } from './app/selectionContext'
import { UnitsProvider } from './app/units'
import { useHashRoute } from './app/useHashRoute'
import { useLayout } from './app/useLayout'
import { AppShell } from './components/AppShell'
import { DetailPanel } from './components/DetailPanel'
import { TimelineBar } from './features/timeline/TimelineBar'
import { ExplorePanel, ExploreSummary } from './features/explore/Explore'
import { ForecastsWorkspace } from './features/forecasts/Forecasts'
import { FishingWorkspace } from './features/fishing/Fishing'
import { LabWorkspace } from './features/models/Lab'
import { InsightsWorkspace } from './features/insights/Insights'
import { LayersProvider } from './features/layers/LayersProvider'
import { useLayers } from './features/layers/layersContext'
import { PersistentGlobe } from './features/globe/GlobeView'
import { RadarPanel, RadarSummary } from './features/radar/Radar'

interface SectionConfig {
  /** Sections on the globe show the shared, persistent globe as their workspace. */
  globe?: boolean
  workspace?: ReactNode
  /** Detail panel title + content; omitted for full-width sections. */
  panel?: { title: string; content: ReactNode; summary?: ReactNode }
  /** Time-driven sections show the timeline once a layer is on. */
  timeline?: boolean
}

const SECTIONS: Record<Route, SectionConfig> = {
  explore: {
    globe: true,
    panel: { title: 'Location', content: <ExplorePanel />, summary: <ExploreSummary /> },
    timeline: true,
  },
  radar: {
    globe: true,
    panel: { title: 'Layers', content: <RadarPanel />, summary: <RadarSummary /> },
    timeline: true,
  },
  forecasts: { workspace: <ForecastsWorkspace /> },
  fishing: { workspace: <FishingWorkspace /> },
  lab: { workspace: <LabWorkspace /> },
  insights: { workspace: <InsightsWorkspace /> },
}

export default function App() {
  return (
    <UnitsProvider>
      <SavedPlacesProvider>
        <SelectionProvider>
          <ForecastProvider>
            <LayersProvider>
              <Tempest />
            </LayersProvider>
          </ForecastProvider>
        </SelectionProvider>
      </SavedPlacesProvider>
    </UnitsProvider>
  )
}

function Tempest() {
  const [route] = useHashRoute()
  const layout = useLayout()
  const section = SECTIONS[route]
  const { selected } = useSelection()
  const { active, image } = useLayers()

  return (
    <AppShell
      route={route}
      layout={layout}
      workspace={
        <>
          {/* One globe for the session: hidden, not destroyed, in the other sections. */}
          <PersistentGlobe visible={!!section.globe} />
          {section.workspace}
        </>
      }
      workspaceFooter={section.timeline && (active || image) ? <TimelineBar /> : undefined}
      details={
        section.panel && (
          // key: reset drawer/sheet state when switching sections
          <DetailPanel
            key={route}
            // A new selection opens the sheet (mobile) or drawer (tablet) to show it.
            revealKey={selected ? placeKey(selected) : null}
            layout={layout}
            title={section.panel.title}
            summary={section.panel.summary}
          >
            {section.panel.content}
          </DetailPanel>
        )
      }
    />
  )
}
