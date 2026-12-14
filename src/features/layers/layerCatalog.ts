import type { GridLayer, LayerDefinition, LayerSource } from './layerTypes'

const OPEN_METEO: LayerSource = {
  provider: 'Open-Meteo.com',
  url: 'https://open-meteo.com/',
  licence: 'CC BY 4.0',
}

/** Fill for grid cells the provider returned no value for. */
export const NO_DATA_COLOR = '#0a0d12'

// Stepped scales rather than continuous ramps: each colour maps to a band the
// legend names, so a reading never depends on judging a shade.

/** Diverging around freezing: blue arm below, red arm above, neutral at 0 °C. */
const TEMPERATURE: GridLayer = {
  id: 'temperature',
  name: 'Temperature at 2 m',
  kind: 'model-forecast',
  status: 'available',
  variable: 'temperature',
  quantity: 'temperature',
  valueNote: 'Air temperature 2 m above ground at the valid time.',
  source: OPEN_METEO,
  scale: [
    { min: null, max: -35, color: '#1b64be' },
    { min: -35, max: -25, color: '#338ced' },
    { min: -25, max: -15, color: '#6aabf1' },
    { min: -15, max: -5, color: '#b6d5f8' },
    { min: -5, max: 5, color: '#c8cbd0' },
    { min: 5, max: 15, color: '#f7c9ad' },
    { min: 15, max: 25, color: '#f18a59' },
    { min: 25, max: 35, color: '#dc3c3d' },
    { min: 35, max: null, color: '#9e1f2a' },
  ],
}

/** Sequential blue; below 0.1 mm is "dry" and left unfilled. */
const PRECIPITATION: GridLayer = {
  id: 'precipitation',
  name: 'Precipitation',
  kind: 'model-forecast',
  status: 'available',
  variable: 'precipitation',
  quantity: 'precipitation',
  valueNote: 'Rain, showers and snow (as water) in the hour ending at the valid time.',
  source: OPEN_METEO,
  scale: [
    { min: null, max: 0.1, color: null },
    { min: 0.1, max: 0.5, color: '#b6d5f8' },
    { min: 0.5, max: 2, color: '#6aabf1' },
    { min: 2, max: 5, color: '#338ced' },
    { min: 5, max: 10, color: '#1b64be' },
    { min: 10, max: null, color: '#0f4a96' },
  ],
}

/** Grey to white, like cloud itself; mostly clear sky is left unfilled. */
const CLOUD_COVER: GridLayer = {
  id: 'cloud-cover',
  name: 'Cloud cover',
  kind: 'model-forecast',
  status: 'available',
  variable: 'cloudCover',
  quantity: 'percent',
  valueNote: 'Share of the sky covered by cloud at any height, at the valid time.',
  source: OPEN_METEO,
  scale: [
    { min: null, max: 25, color: null },
    { min: 25, max: 50, color: '#5d646d' },
    { min: 50, max: 75, color: '#9aa0a7' },
    { min: 75, max: null, color: '#e3e6e9' },
  ],
}

export const LAYERS: LayerDefinition[] = [
  {
    id: 'radar',
    name: 'Precipitation radar',
    kind: 'observation',
    status: 'planned',
    reason: 'No radar provider connected',
  },
  {
    id: 'satellite',
    name: 'Satellite cloud',
    kind: 'observation',
    status: 'planned',
    reason: 'No satellite provider connected',
  },
  PRECIPITATION,
  CLOUD_COVER,
  TEMPERATURE,
]

export const GRID_LAYERS: GridLayer[] = LAYERS.filter((l): l is GridLayer => l.status === 'available')

export function gridLayer(id: string | null): GridLayer | null {
  return GRID_LAYERS.find((l) => l.id === id) ?? null
}
