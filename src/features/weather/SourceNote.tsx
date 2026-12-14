import { useNow } from '../../app/useNow'
import type { DataSource } from '../../types/weather'
import { formatAge } from '../../utils/time'
import styles from './SourceNote.module.css'

/** Required attribution plus where and when the data came from. */
export function SourceNote({ source }: { source: DataSource }) {
  const now = useNow()
  return (
    <p className={styles.note}>
      Weather data by{' '}
      <a href={source.url} target="_blank" rel="noreferrer">
        Open-Meteo.com
      </a>{' '}
      (
      <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
        CC BY 4.0
      </a>
      ) · retrieved {formatAge(source.retrievedAt, now)}
    </p>
  )
}
