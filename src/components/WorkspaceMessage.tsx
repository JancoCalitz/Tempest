import type { ReactNode } from 'react'
import styles from './WorkspaceMessage.module.css'

/** Centres a state message (and optional figure) inside the workspace. */
export function WorkspaceMessage({ figure, children }: { figure?: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.wrap}>
      {figure && <div className={styles.figure}>{figure}</div>}
      {children}
    </div>
  )
}
