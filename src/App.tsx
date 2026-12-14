import type { ReactNode } from 'react'
import type { Route } from './app/routes'
import { ForecastProvider } from './app/forecast'
import { SelectionProvider } from './app/selection'
import { UnitsProvider } from './app/units'
import { useHashRoute } from './app/useHashRoute'
import { useLayout } from './app/useLayout'
import { AppShell } from './components/AppShell'
import { DetailPanel } from './components/DetailPanel'
import { TimelineBar } from './features/timeline/TimelineBar'
import { ExplorePanel, ExploreSummary, ExploreWorkspace } from './features/explore/Explore'
import { ForecastsWorkspace } from './features/forecasts/Forecasts'
import { InsightsWorkspace, LabWorkspace } from './features/placeholders'
import { LayersProvider } from './features/layers/LayersProvider'
import { RadarPanel, RadarWorkspace } from './features/radar/Radar'

interface SectionConfig {
  workspace: ReactNode
  /** Detail panel title + content; omitted for full-width sections. */
  panel?: { title: string; content: ReactNode; summary?: ReactNode }
  /** Time-driven sections show the timeline. */
  timeline?: boolean
}

const SECTIONS: Record<Route, SectionConfig> = {
  explore: {
    workspace: <ExploreWorkspace />,
    panel: { title: 'Location', content: <ExplorePanel />, summary: <ExploreSummary /> },
    timeline: true,
  },
  radar: {
    workspace: <RadarWorkspace />,
    panel: { title: 'Layers', content: <RadarPanel /> },
    timeline: true,
  },
  forecasts: { workspace: <ForecastsWorkspace /> },
  lab: { workspace: <LabWorkspace /> },
  insights: { workspace: <InsightsWorkspace /> },
}

export default function App() {
  return (
    <UnitsProvider>
      <SelectionProvider>
        <ForecastProvider>
          <LayersProvider>
            <Tempest />
          </LayersProvider>
        </ForecastProvider>
      </SelectionProvider>
    </UnitsProvider>
  )
}

function Tempest() {
  const [route, navigate] = useHashRoute()
  const layout = useLayout()
  const section = SECTIONS[route]

  return (
    <AppShell
      route={route}
      layout={layout}
      workspace={section.workspace}
      workspaceFooter={section.timeline ? <TimelineBar /> : undefined}
      // Sections without a location view jump to Explore so the choice is visible.
      onPlaceChosen={() => {
        if (route !== 'explore' && route !== 'forecasts') navigate('explore')
      }}
      details={
        section.panel && (
          // key: reset drawer/sheet state when switching sections
          <DetailPanel
            key={route}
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
