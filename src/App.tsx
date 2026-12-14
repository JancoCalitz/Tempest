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
import { LabWorkspace } from './features/models/Lab'
import { InsightsWorkspace } from './features/placeholders'
import { LayersProvider } from './features/layers/LayersProvider'
import { GlobeView } from './features/globe/GlobeView'
import { RadarPanel, RadarSummary } from './features/radar/Radar'

interface SectionConfig {
  workspace: ReactNode
  /** Detail panel title + content; omitted for full-width sections. */
  panel?: { title: string; content: ReactNode; summary?: ReactNode }
  /** Time-driven sections show the timeline. */
  timeline?: boolean
}

const SECTIONS: Record<Route, SectionConfig> = {
  explore: {
    // Same component in both sections, so React keeps one globe (and camera) across them.
    workspace: <GlobeView />,
    panel: { title: 'Location', content: <ExplorePanel />, summary: <ExploreSummary /> },
    timeline: true,
  },
  radar: {
    workspace: <GlobeView />,
    panel: { title: 'Layers', content: <RadarPanel />, summary: <RadarSummary /> },
    timeline: true,
  },
  forecasts: { workspace: <ForecastsWorkspace /> },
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
  const [route, navigate] = useHashRoute()
  const layout = useLayout()
  const section = SECTIONS[route]
  const { selected } = useSelection()

  return (
    <AppShell
      route={route}
      layout={layout}
      workspace={section.workspace}
      workspaceFooter={section.timeline ? <TimelineBar /> : undefined}
      // Sections without a globe or location view jump to Explore so the choice is visible.
      onPlaceChosen={() => {
        if (route === 'insights') navigate('explore')
      }}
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
