import { useId, useState, type ReactNode } from 'react'
import styles from './Card.module.css'

interface CardProps {
  heading: ReactNode
  /** Short qualifier after the heading ("model forecast"); part of the accessible name. */
  qualifier?: string
  /** Controls on the right of the heading, such as a variable switch. */
  actions?: ReactNode
  /** One line under the heading. */
  note?: ReactNode
  /** Starts closed behind its heading: for secondary detail on small screens. */
  folded?: boolean
  children: ReactNode
}

/** One block of a page: a flat surface with a heading row. Never nest cards. */
export function Card({ heading, qualifier, actions, note, folded = false, children }: CardProps) {
  const id = useId()
  const [opened, setOpened] = useState(false)
  const open = !folded || opened
  const title = (
    <>
      {heading}
      {qualifier && <> <span className={styles.qualifier}>{qualifier}</span></>}
    </>
  )
  return (
    <section className={styles.card} aria-labelledby={id}>
      <div className={styles.head}>
        <h3 id={id} className={styles.title}>
          {folded ? (
            <button type="button" className={styles.fold} aria-expanded={open} onClick={() => setOpened((v) => !v)}>
              <span>{title}</span>
            </button>
          ) : (
            title
          )}
        </h3>
        {open && actions && <div className={styles.actions}>{actions}</div>}
        {note && <p className={styles.note}>{note}</p>}
      </div>
      {open && children}
    </section>
  )
}
