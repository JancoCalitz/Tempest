import { useId, type ReactNode } from 'react'
import styles from './Section.module.css'

/** A panel section separated by a hairline — no card chrome. */
export function Section({ heading, children }: { heading?: string; children: ReactNode }) {
  const id = useId()
  return (
    <section className={styles.section} aria-labelledby={heading ? id : undefined}>
      {heading && (
        <h3 id={id} className={styles.heading}>
          {heading}
        </h3>
      )}
      {children}
    </section>
  )
}
