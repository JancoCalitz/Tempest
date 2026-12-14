import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import styles from './BottomSheet.module.css'

export type SheetSnap = 'peek' | 'half' | 'full'

const ORDER: SheetSnap[] = ['peek', 'half', 'full']

interface BottomSheetProps {
  title: string
  summary?: ReactNode
  children: ReactNode
  /** When this changes to a new non-null value, a peeking sheet opens to half height. */
  revealKey?: string | null
}

/** Drag distance (px) that commits a snap change. */
const DRAG_THRESHOLD = 32
/** Share of the viewport height beyond which a drag moves two snaps, e.g. full straight to peek. */
const LONG_DRAG = 0.4

const HANDLE_LABEL: Record<SheetSnap, string> = {
  peek: 'Show details',
  half: 'Show all details',
  full: 'Collapse details',
}

/**
 * Mobile detail surface with three heights: a peek of the title so the globe
 * stays usable, half height with the globe still visible, and full height.
 * Tap the handle to step through them, drag to move one step (two for a long
 * drag, so the sheet settles near where the finger let go), Escape to peek.
 */
export function BottomSheet({ title, summary, children, revealKey = null }: BottomSheetProps) {
  const [snap, setSnap] = useState<SheetSnap>('peek')
  const [dragOffset, setDragOffset] = useState(0)
  const [lastReveal, setLastReveal] = useState(revealKey)
  const startY = useRef<number | null>(null)
  const dragged = useRef(false)
  const bodyId = useId()

  // A new selection brings its details into view (state adjusted during render, no effect).
  if (revealKey !== lastReveal) {
    setLastReveal(revealKey)
    if (revealKey !== null && snap === 'peek') setSnap('half')
  }

  const step = (by: number) => setSnap((s) => ORDER[Math.max(0, Math.min(ORDER.length - 1, ORDER.indexOf(s) + by))])

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    startY.current = e.clientY
    dragged.current = false
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (startY.current === null) return
    const dy = e.clientY - startY.current
    if (Math.abs(dy) > 4) dragged.current = true
    // Follow the finger only where there is somewhere to go.
    const min = snap === 'full' ? 0 : -Infinity
    const max = snap === 'peek' ? 0 : Infinity
    setDragOffset(Math.max(min, Math.min(max, dy)))
  }

  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    if (startY.current === null) return
    const dy = e.clientY - startY.current
    startY.current = null
    setDragOffset(0)
    const steps = Math.abs(dy) > window.innerHeight * LONG_DRAG ? 2 : 1
    if (dy < -DRAG_THRESHOLD) step(steps)
    else if (dy > DRAG_THRESHOLD) step(-steps)
  }

  const onClick = () => {
    // A drag already decided the state; a plain tap steps up, and from full back to peek.
    if (dragged.current) {
      dragged.current = false
      return
    }
    setSnap((s) => (s === 'full' ? 'peek' : ORDER[ORDER.indexOf(s) + 1]))
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && snap !== 'peek') {
      e.stopPropagation()
      setSnap('peek')
    }
  }

  return (
    <section
      className={styles.sheet}
      data-snap={snap}
      data-dragging={dragOffset !== 0}
      style={dragOffset ? { translate: `0 ${dragOffset}px` } : undefined}
      aria-label={title}
      onKeyDown={onKeyDown}
    >
      <button
        type="button"
        className={styles.handle}
        aria-expanded={snap !== 'peek'}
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
        <span className="visually-hidden">{HANDLE_LABEL[snap]}</span>
      </button>
      <div id={bodyId} className={styles.body} inert={snap === 'peek'}>
        {children}
      </div>
    </section>
  )
}
