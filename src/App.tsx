import type { ReactNode } from 'react'
import type { Route } from './app/routes'
import { useHashRoute } from './app/useHashRoute'
import { useLayout } from './app/useLayout'
import { AppShell } from './components/AppShell'
import { DetailPanel } from './components/DetailPanel'
import { TimelineBar } from './components/TimelineBar'
import { ExplorePanel, ExploreWorkspace } from './features/explore/Explore'
import { ForecastsWorkspace, InsightsWorkspace, LabWorkspace } from './features/placeholders'
import { RadarPanel, RadarWorkspace } from './features/radar/Radar'

interface SectionConfig {
  workspace: ReactNode
  /** Detail panel title + content; omitted for full-width sections. */
  panel?: { title: string; content: ReactNode }
  /** Time-driven sections show the timeline. */
  timeline?: boolean
}

const SECTIONS: Record<Route, SectionConfig> = {
  explore: {
    workspace: <ExploreWorkspace />,
    panel: { title: 'Location', content: <ExplorePanel /> },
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
  const [route] = useHashRoute()
  const layout = useLayout()
  const section = SECTIONS[route]

  return (
    <AppShell
      route={route}
      layout={layout}
      workspace={section.workspace}
      workspaceFooter={section.timeline ? <TimelineBar /> : undefined}
      details={
        section.panel && (
          // key: reset drawer/sheet state when switching sections
          <DetailPanel key={route} layout={layout} title={section.panel.title}>
            {section.panel.content}
          </DetailPanel>
        )
      }
    />
  )
}
