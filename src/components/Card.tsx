import { useId, type ReactNode } from 'react'
import styles from './Card.module.css'

interface CardProps {
  heading: ReactNode
  /** Short qualifier after the heading ("model forecast"); part of the accessible name. */
  qualifier?: string
  /** Controls on the right of the heading, such as a variable switch. */
  actions?: ReactNode
  /** One line under the heading. */
  note?: ReactNode
  children: ReactNode
}

/** One block of a page: a flat surface with a heading row. Never nest cards. */
export function Card({ heading, qualifier, actions, note, children }: CardProps) {
  const id = useId()
  return (
    <section className={styles.card} aria-labelledby={id}>
      <div className={styles.head}>
        <h3 id={id} className={styles.title}>
          {heading}
          {qualifier && <> <span className={styles.qualifier}>{qualifier}</span></>}
        </h3>
        {actions && <div className={styles.actions}>{actions}</div>}
        {note && <p className={styles.note}>{note}</p>}
      </div>
      {children}
    </section>
  )
}
