import type { GridLayer, ImageLayer, LayerDefinition, LayerSource } from './layerTypes'

const OPEN_METEO: LayerSource = {
  provider: 'Open-Meteo.com',
  url: 'https://open-meteo.com/',
  licence: 'CC BY 4.0',
}

const LIBREWXR: LayerSource = {
  provider: 'LibreWXR',
  url: 'https://librewxr.net/',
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

/**
 * SPC's Significant Hail Parameter, from model levels (src/utils/hail.ts).
 * Single-hue magenta, apart from the blues and the temperature ramp; below 0.5
 * is left unfilled. The edges are SPC's reading points: 1 favourable, 4 very high.
 */
const HAIL: GridLayer = {
  id: 'hail',
  name: 'Hail risk (SHIP)',
  kind: 'model-forecast',
  status: 'available',
  variable: 'hail',
  quantity: 'index',
  valueNote:
    'Significant Hail Parameter, a NOAA Storm Prediction Center index, worked out by Tempest from the model forecast for the valid hour. Above 1 the air favours hail of 5 cm or larger if thunderstorms form; above 4 it is very favourable.',
  caveat:
    'A model-derived estimate of the hail environment, not a forecast that hail will fall: storms may not form at all. The index was developed from US hail reports and is not tested elsewhere, including southern Africa. Official warnings come first.',
  source: OPEN_METEO,
  scale: [
    { min: null, max: 0.5, color: null },
    { min: 0.5, max: 1, color: '#f3c4e4' },
    { min: 1, max: 2, color: '#e07cc0' },
    { min: 2, max: 4, color: '#c03d98' },
    { min: 4, max: null, color: '#861a6b' },
  ],
}

/**
 * Rain-rate edges (mm/h) of LibreWXR's "Universal Blue" colour steps, which
 * change every 5 dBZ from 10 dBZ. Converted with Marshall-Palmer (Z = 200 R^1.6),
 * the relation LibreWXR uses for the satellite estimate, so they are approximate.
 */
const RAIN_RATE: ImageLayer = {
  id: 'rain-now',
  name: 'Rain now',
  kind: 'observation',
  status: 'imagery',
  product: 'rain',
  quantity: 'precipitationRate',
  valueNote:
    'Where rain is falling, every 10 minutes for the last two hours, then a one-hour nowcast. Ground radar where a country shares it; elsewhere, including southern Africa, NOAA’s satellite rain estimate (RRQPE).',
  source: LIBREWXR,
  groups: [
    { label: 'Light', min: null, max: 1.3 },
    { label: 'Moderate', min: 1.3, max: 5.6 },
    { label: 'Heavy', min: 5.6, max: 24 },
    { label: 'Very heavy', min: 24, max: 100 },
    { label: 'Extreme', min: 100, max: null },
  ],
  scale: [
    { min: null, max: 0.15, color: '#cec087' },
    { min: 0.15, max: 0.3, color: '#88ddee' },
    { min: 0.3, max: 0.6, color: '#0099cc' },
    { min: 0.6, max: 1.3, color: '#0077aa' },
    { min: 1.3, max: 2.7, color: '#005588' },
    { min: 2.7, max: 5.6, color: '#ffee00' },
    { min: 5.6, max: 12, color: '#ffaa00' },
    { min: 12, max: 24, color: '#ff7700' },
    { min: 24, max: 49, color: '#ff4400' },
    { min: 49, max: 100, color: '#ee0000' },
    { min: 100, max: 200, color: '#990000' },
    { min: 200, max: null, color: '#ff77ff' },
  ],
}

const SATELLITE: ImageLayer = {
  id: 'satellite',
  name: 'Satellite cloud',
  kind: 'observation',
  status: 'imagery',
  product: 'satellite',
  quantity: null,
  scale: null,
  valueNote:
    'Hourly picture from weather satellites (NOAA GMGSI mosaic of GOES, Meteosat and Himawari): visible light by day, infrared cloud tops at night.',
  source: LIBREWXR,
}

export const LAYERS: LayerDefinition[] = [RAIN_RATE, SATELLITE, PRECIPITATION, HAIL, CLOUD_COVER, TEMPERATURE]

export const GRID_LAYERS: GridLayer[] = LAYERS.filter((l): l is GridLayer => l.status === 'available')

export function gridLayer(id: string | null): GridLayer | null {
  return GRID_LAYERS.find((l) => l.id === id) ?? null
}

export const IMAGE_LAYERS: ImageLayer[] = LAYERS.filter((l): l is ImageLayer => l.status === 'imagery')

export function imageLayer(id: string | null): ImageLayer | null {
  return IMAGE_LAYERS.find((l) => l.id === id) ?? null
}
