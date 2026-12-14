import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Layout } from '../app/useLayout'
import { BottomSheet } from './BottomSheet'
import { Button } from './Button'
import { CloseIcon, PanelIcon } from './icons'
import styles from './DetailPanel.module.css'

interface DetailPanelProps {
  layout: Layout
  title: string
  /** One-line summary shown in the collapsed mobile sheet. */
  summary?: ReactNode
  children: ReactNode
}

/**
 * The selected-location / section detail surface. One component, three
 * presentations: docked column (desktop), overlay drawer (tablet),
 * bottom sheet (mobile).
 */
export function DetailPanel({ layout, title, summary, children }: DetailPanelProps) {
  if (layout === 'mobile') {
    return (
      <BottomSheet title={title} summary={summary}>
        {children}
      </BottomSheet>
    )
  }
  if (layout === 'tablet') {
    return <Drawer title={title}>{children}</Drawer>
  }
  return (
    <aside className={`${styles.panel} ${styles.docked}`} aria-label={title}>
      <header className={styles.header}>
        <h2 className={styles.title}>{title}</h2>
      </header>
      <div className={styles.body}>{children}</div>
    </aside>
  )
}

function Drawer({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        toggleRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <Button
        ref={toggleRef}
        className={styles.drawerToggle}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        <PanelIcon />
        {title}
      </Button>
      <aside
        id={id}
        className={`${styles.panel} ${styles.drawer}`}
        data-open={open}
        aria-label={title}
        inert={!open}
      >
        <header className={styles.header}>
          <h2 className={styles.title}>{title}</h2>
          <Button
            ref={closeRef}
            variant="quiet"
            size="sm"
            icon
            aria-label={`Close ${title}`}
            onClick={() => {
              setOpen(false)
              toggleRef.current?.focus()
            }}
          >
            <CloseIcon />
          </Button>
        </header>
        <div className={styles.body}>{children}</div>
      </aside>
    </>
  )
}
