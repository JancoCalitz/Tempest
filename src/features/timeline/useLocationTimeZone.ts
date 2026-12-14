import { useForecast } from '../../app/forecastContext'
import { useSelection } from '../../app/selectionContext'

/** Timezone of the selected place: from its forecast, else its search result, else UTC. */
export function useLocationTimeZone(): string {
  const { state } = useForecast()
  const { selected } = useSelection()
  if (state.status === 'ready') return state.forecast.timezone
  return selected?.timezone ?? 'UTC'
}
