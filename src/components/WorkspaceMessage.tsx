import type { ReactNode } from 'react'
import styles from './WorkspaceMessage.module.css'

interface WorkspaceMessageProps {
  figure?: ReactNode
  /** Set when the message sits under other controls that already clear the floating search. */
  belowControls?: boolean
  children: ReactNode
}

/** Centres a state message (and optional figure) inside the workspace. */
export function WorkspaceMessage({ figure, belowControls = false, children }: WorkspaceMessageProps) {
  return (
    <div className={styles.wrap} data-below-controls={belowControls || undefined}>
      {figure && <div className={styles.figure}>{figure}</div>}
      {children}
    </div>
  )
}
