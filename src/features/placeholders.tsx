import { EmptyState } from '../components/States'
import { WorkspaceMessage } from '../components/WorkspaceMessage'

// Full-width sections that are not built yet. Each describes what will live
// here in concrete terms, without pretending data exists.

export function LabWorkspace() {
  return (
    <WorkspaceMessage>
      <EmptyState title="No models compared">
        <p>
          Compare ECMWF IFS, NOAA GFS and DWD ICON forecasts for one place. Each series will carry its
          model run time, valid time and grid resolution.
        </p>
        <p>Where models disagree, it is shown as disagreement, not as a probability.</p>
      </EmptyState>
    </WorkspaceMessage>
  )
}

export function InsightsWorkspace() {
  return (
    <WorkspaceMessage>
      <EmptyState title="No history loaded">
        <p>
          Monthly and seasonal temperature and rainfall for a chosen place, with anomalies measured
          against a stated reference period such as 1991–2020.
        </p>
        <p>Observations, reanalysis and climate averages are labelled separately from forecasts.</p>
      </EmptyState>
    </WorkspaceMessage>
  )
}
