import type { ReactNode } from 'react'
import styles from './Disclosure.module.css'

/** Detail that is one tap away: full tables, methods, long explanations. */
export function Disclosure({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className={styles.disclosure}>
      <summary>{summary}</summary>
      <div className={styles.body}>{children}</div>
    </details>
  )
}
