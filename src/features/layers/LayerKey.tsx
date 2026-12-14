import { useLayout } from '../../app/useLayout'
import { DATA_KIND_LABEL } from './layerTypes'
import { useLayers } from './layersContext'
import { GroupedLegend, Legend } from './Legend'
import styles from './LayerKey.module.css'

/**
 * Compact key on the globe, so the colours are explained on every view that
 * shows them. Collapsed by default on phones, where it would cover the map.
 */
export function LayerKey() {
  const { active, image, grid, imagery, steps, timeIndex, lightning } = useLayers()
  const layout = useLayout()
  if (image) {
    if (imagery.status !== 'ready') return null
    const kind = steps[timeIndex]?.kind ?? image.kind
    return (
      <details className={styles.key} open={layout !== 'mobile'} aria-label="Layer key">
        <summary className={styles.summary}>
          <span className={styles.title}>{image.name}</span>
          <span className={styles.kind}>{DATA_KIND_LABEL[kind]} · LibreWXR</span>
        </summary>
        <div className={styles.body}>
          {image.scale && image.quantity ? (
            <>
              {image.groups ? (
                <GroupedLegend layer={{ name: image.name, scale: image.scale, quantity: image.quantity, groups: image.groups }} />
              ) : (
                <Legend layer={{ name: image.name, scale: image.scale, quantity: image.quantity }} compact noData={false} />
              )}
              {lightning && (
                <p className={styles.note}>
                  <span className={styles.dot} aria-hidden="true" /> Lightning (about 25 min late)
                </p>
              )}
              <p className={styles.note}>Approximate rate; satellite estimate where there is no radar</p>
            </>
          ) : (
            <p className={styles.note}>Visible light by day, infrared at night</p>
          )}
        </div>
      </details>
    )
  }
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
