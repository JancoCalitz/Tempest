import { EmptyState } from '../components/States'
import { WorkspaceMessage } from '../components/WorkspaceMessage'

// Full-width sections that are not built yet. Each describes what will live
// here in concrete terms, without pretending data exists.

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
