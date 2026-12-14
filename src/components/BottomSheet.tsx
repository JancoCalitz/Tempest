import { useId, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import styles from './BottomSheet.module.css'

interface BottomSheetProps {
  title: string
  summary?: ReactNode
  children: ReactNode
}

/** Drag distance (px) that commits an expand/collapse gesture. */
const DRAG_THRESHOLD = 32

/**
 * Mobile detail surface. Collapsed it shows a peek of the title so the globe
 * stays usable; tap or drag the handle to expand.
 */
export function BottomSheet({ title, summary, children }: BottomSheetProps) {
  const [expanded, setExpanded] = useState(false)
  const [dragOffset, setDragOffset] = useState(0)
  const startY = useRef<number | null>(null)
  const dragged = useRef(false)
  const bodyId = useId()

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    startY.current = e.clientY
    dragged.current = false
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (startY.current === null) return
    const dy = e.clientY - startY.current
    if (Math.abs(dy) > 4) dragged.current = true
    // Only follow the finger in the direction that makes sense.
    setDragOffset(expanded ? Math.max(0, dy) : Math.min(0, dy))
  }

  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    if (startY.current === null) return
    const dy = e.clientY - startY.current
    startY.current = null
    setDragOffset(0)
    if (dy < -DRAG_THRESHOLD) setExpanded(true)
    else if (dy > DRAG_THRESHOLD) setExpanded(false)
  }

  const onClick = () => {
    // A drag already decided the state; a plain tap toggles.
    if (dragged.current) {
      dragged.current = false
      return
    }
    setExpanded((x) => !x)
  }

  return (
    <section
      className={styles.sheet}
      data-expanded={expanded}
      data-dragging={dragOffset !== 0}
      style={dragOffset ? { translate: `0 ${dragOffset}px` } : undefined}
      aria-label={title}
    >
      <button
        type="button"
        className={styles.handle}
        aria-expanded={expanded}
        aria-controls={bodyId}
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          startY.current = null
          setDragOffset(0)
        }}
      >
        <span className={styles.grip} aria-hidden="true" />
        <span className={styles.heading}>
          <h2 className={styles.title}>{title}</h2>
          {summary && <span className={styles.summary}>{summary}</span>}
        </span>
        <span className="visually-hidden">{expanded ? 'Collapse details' : 'Expand details'}</span>
      </button>
      <div id={bodyId} className={styles.body} inert={!expanded}>
        {children}
      </div>
    </section>
  )
}
