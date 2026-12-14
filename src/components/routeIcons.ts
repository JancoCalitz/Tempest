import type { JSX } from 'react'
import type { Route } from '../app/routes'
import {
  ExploreIcon,
  ForecastsIcon,
  InsightsIcon,
  LabIcon,
  RadarIcon,
  type IconProps,
} from './icons'

export const ROUTE_ICONS: Record<Route, (p: IconProps) => JSX.Element> = {
  explore: ExploreIcon,
  radar: RadarIcon,
  forecasts: ForecastsIcon,
  lab: LabIcon,
  insights: InsightsIcon,
}
