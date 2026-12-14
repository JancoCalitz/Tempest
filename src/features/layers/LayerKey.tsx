import { useLayout } from '../../app/useLayout'
import { DATA_KIND_LABEL } from './layerTypes'
import { useLayers } from './layersContext'
import { Legend } from './Legend'
import styles from './LayerKey.module.css'

/**
 * Compact key on the globe, so the colours are explained on every view that
 * shows them. Collapsed by default on phones, where it would cover the map.
 */
export function LayerKey() {
  const { active, grid } = useLayers()
  const layout = useLayout()
  if (!active || grid.status !== 'ready') return null
  return (
    <details className={styles.key} open={layout !== 'mobile'} aria-label="Layer key">
      <summary className={styles.summary}>
        <span className={styles.title}>{active.name}</span>
        <span className={styles.kind}>{DATA_KIND_LABEL[active.kind]} · Open-Meteo</span>
      </summary>
      <div className={styles.body}>
        <Legend layer={active} compact />
        <p className={styles.note}>{grid.field.spacing}° grid, blended between points</p>
      </div>
    </details>
  )
}
