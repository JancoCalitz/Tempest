import { useUnits } from '../../app/unitsContext'
import { NO_DATA_COLOR } from './layerCatalog'
import type { Quantity, ScaleBand } from './layerTypes'
import { bandLabel } from './scale'
import styles from './Legend.module.css'

/**
 * Colour key for a layer. Every band is named in text, so no reading depends
 * on colour alone. Unfilled bands and missing data are listed explicitly.
 */
export function Legend({
  layer,
  compact = false,
  noData = true,
}: {
  layer: { name: string; scale: ScaleBand[]; quantity: Quantity }
  compact?: boolean
  /** List the "No data" fill; image layers have none (they are blank where nothing was observed). */
  noData?: boolean
}) {
  const { units } = useUnits()
  // Highest values first, like a thermometer.
  const bands = [...layer.scale].reverse()
  return (
    <ul className={styles.legend} data-compact={compact || undefined} aria-label={`${layer.name} colour key`}>
      {bands.map((band) => (
        <li key={`${band.min}:${band.max}`} className={styles.item}>
          <span
            className={styles.swatch}
            data-empty={band.color ? undefined : 'true'}
            style={band.color ? { background: band.color } : undefined}
            aria-hidden="true"
          />
          <span>
            {bandLabel(band, layer.quantity, units)}
            {!band.color && <span className={styles.aside}>: no fill</span>}
          </span>
        </li>
      ))}
      {noData && (
        <li className={styles.item}>
          <span className={styles.swatch} data-missing="true" style={{ background: NO_DATA_COLOR }} aria-hidden="true" />
          <span>No data</span>
        </li>
      )}
    </ul>
  )
}

/**
 * Short key: named ranges, each showing every colour it covers, so the globe
 * key stays small without hiding a colour.
 */
export function GroupedLegend({
  layer,
}: {
  layer: { name: string; scale: ScaleBand[]; quantity: Quantity; groups: { label: string; min: number | null; max: number | null }[] }
}) {
  const { units } = useUnits()
  const within = (band: ScaleBand, g: { min: number | null; max: number | null }) =>
    (g.min === null || (band.min !== null && band.min >= g.min)) && (g.max === null || (band.max !== null && band.max <= g.max))
  return (
    <ul className={styles.legend} data-compact aria-label={`${layer.name} colour key`}>
      {[...layer.groups].reverse().map((g) => (
        <li key={g.label} className={styles.item}>
          <span className={styles.swatches} aria-hidden="true">
            {layer.scale
              .filter((b) => within(b, g) && b.color)
              .map((b) => (
                <span key={`${b.min}:${b.max}`} className={styles.swatch} style={{ background: b.color! }} />
              ))}
          </span>
          <span>
            {g.label} <span className={styles.aside}>· {bandLabel({ ...g, color: null }, layer.quantity, units).toLowerCase()}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
