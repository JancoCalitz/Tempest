/** A frame of ready-made image tiles for the globe (rain now, satellite). */
export interface ImageTiles {
  /** URL template with {z}/{x}/{y}. */
  url: string
  opacity: number
  /** Deepest zoom requested: the data's detail runs out beyond it, and it keeps the request count fair. */
  maximumLevel: number
  /** Short source line for the globe's credit area. */
  credit: string
}

/** NOAA RRQPE is stored at 0.04° (~4 km); zoom 7 tiles are ~1.2 km per pixel at the equator. */
export const RAIN_MAX_LEVEL = 7
/** The GMGSI satellite mosaic is ~8 km per pixel. */
export const SATELLITE_MAX_LEVEL = 6

export const RAIN_CREDIT =
  'Rain: LibreWXR (CC BY 4.0), from national radar composites (Italy: Radar-DPC, CC BY-SA 4.0) and NOAA Enterprise Rain Rate (RRQPE) · Lightning: contains modified EUMETSAT Meteosat data; NOAA GOES-R GLM'
export const SATELLITE_CREDIT = 'Satellite: LibreWXR (CC BY 4.0) · NOAA GMGSI'
