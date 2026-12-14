import { useId } from 'react'
import { EmptyState } from '../../components/States'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import { Section } from '../../components/Section'
import styles from './Radar.module.css'

type DataKind = 'Observed' | 'Model forecast'

interface PlannedLayer {
  name: string
  kind: DataKind
}

// Observation and forecast layers are listed separately so a model field can
// never be mistaken for live radar.
const PLANNED_LAYERS: PlannedLayer[] = [
  { name: 'Precipitation radar', kind: 'Observed' },
  { name: 'Satellite cloud', kind: 'Observed' },
  { name: 'Precipitation', kind: 'Model forecast' },
  { name: 'Cloud cover', kind: 'Model forecast' },
  { name: 'Temperature at 2 m', kind: 'Model forecast' },
  { name: 'Wind at 10 m', kind: 'Model forecast' },
]

export function RadarWorkspace() {
  return (
    <WorkspaceMessage>
      <EmptyState title="No layer loaded">
        <p>
          Radar and satellite imagery will appear here stamped with its observation time and source.
          Model forecast layers are labelled with their run and valid times.
        </p>
        <p>Radar coverage differs by country. Areas without coverage will be marked, not left blank.</p>
      </EmptyState>
    </WorkspaceMessage>
  )
}

export function RadarPanel() {
  const groups: DataKind[] = ['Observed', 'Model forecast']
  return (
    <>
      {groups.map((kind) => (
        <Section key={kind} heading={kind}>
          <ul className={styles.layers}>
            {PLANNED_LAYERS.filter((l) => l.kind === kind).map((layer) => (
              <LayerRow key={layer.name} layer={layer} />
            ))}
          </ul>
        </Section>
      ))}
      <Section>
        <p className="muted">No layer data source is connected yet, so these switches are unavailable.</p>
      </Section>
    </>
  )
}

function LayerRow({ layer }: { layer: PlannedLayer }) {
  const id = useId()
  return (
    <li className={styles.layer}>
      <label htmlFor={id} className={styles.layerName}>
        {layer.name}
      </label>
      <span className={styles.status} id={`${id}-status`}>
        Not connected
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className={styles.switch}
        disabled
        aria-describedby={`${id}-status`}
      />
    </li>
  )
}
