import { useUnits } from '../../app/unitsContext'
import { NO_DATA_COLOR } from './layerCatalog'
import type { GridLayer } from './layerTypes'
import { bandLabel } from './scale'
import styles from './Legend.module.css'

/**
 * Colour key for a layer. Every band is named in text, so no reading depends
 * on colour alone. Unfilled bands and missing data are listed explicitly.
 */
export function Legend({ layer, compact = false }: { layer: GridLayer; compact?: boolean }) {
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
      <li className={styles.item}>
        <span className={styles.swatch} data-missing="true" style={{ background: NO_DATA_COLOR }} aria-hidden="true" />
        <span>No data</span>
      </li>
    </ul>
  )
}
