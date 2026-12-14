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
  /** Changes when there is something new to show (e.g. a new selection): opens the sheet or drawer. */
  revealKey?: string | null
  children: ReactNode
}

/**
 * The selected-location / section detail surface. One component, three
 * presentations: docked column (desktop), overlay drawer (tablet),
 * bottom sheet (mobile).
 */
export function DetailPanel({ layout, title, summary, revealKey = null, children }: DetailPanelProps) {
  if (layout === 'mobile') {
    return (
      <BottomSheet title={title} summary={summary} revealKey={revealKey}>
        {children}
      </BottomSheet>
    )
  }
  if (layout === 'tablet') {
    return (
      <Drawer title={title} revealKey={revealKey}>
        {children}
      </Drawer>
    )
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

function Drawer({ title, revealKey, children }: { title: string; revealKey: string | null; children: ReactNode }) {
  // `byUser`: only a user's own open moves focus into the drawer. Opening because
  // of a new selection leaves focus where it was (the globe or search field).
  const [state, setState] = useState({ open: false, byUser: false })
  const [lastReveal, setLastReveal] = useState(revealKey)
  const id = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const { open, byUser } = state
  const setOpen = (next: boolean | ((o: boolean) => boolean)) =>
    setState((s) => ({ open: typeof next === 'function' ? next(s.open) : next, byUser: true }))

  if (revealKey !== lastReveal) {
    setLastReveal(revealKey)
    if (revealKey !== null && !open) setState({ open: true, byUser: false })
  }

  useEffect(() => {
    if (!open) return
    if (byUser) closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        toggleRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, byUser])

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
