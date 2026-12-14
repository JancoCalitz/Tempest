import type { JSX } from 'react'
import type { Route } from '../app/routes'
import {
  ExploreIcon,
  FishingIcon,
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
  fishing: FishingIcon,
  lab: LabIcon,
  insights: InsightsIcon,
}
