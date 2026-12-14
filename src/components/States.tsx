import type { ReactNode } from 'react'
import { Button } from './Button'
import styles from './States.module.css'

/** Heading level for the state's title: 2 when it stands in for a whole page or workspace, else 3. */
type Level = 2 | 3

interface EmptyStateProps {
  title: string
  level?: Level
  children?: ReactNode
  action?: ReactNode
}

/** Nothing to show yet — explain what will appear and how to get it. */
export function EmptyState({ title, children, action, level = 3 }: EmptyStateProps) {
  const Heading = `h${level}` as const
  return (
    <div className={styles.state}>
      <Heading className={styles.title}>{title}</Heading>
      {children && <div className={styles.body}>{children}</div>}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  )
}

interface LoadingStateProps {
  label: string
}

export function LoadingState({ label }: LoadingStateProps) {
  return (
    <div className={styles.state} role="status" aria-live="polite">
      <div className={styles.progress} aria-hidden="true">
        <span />
      </div>
      <p className={styles.body}>{label}</p>
    </div>
  )
}

interface ErrorStateProps {
  title: string
  level?: Level
  message: string
  onRetry?: () => void
}

export function ErrorState({ title, message, onRetry, level = 3 }: ErrorStateProps) {
  const Heading = `h${level}` as const
  return (
    <div className={`${styles.state} ${styles.error}`} role="alert">
      <Heading className={styles.title}>{title}</Heading>
      <p className={styles.body}>{message}</p>
      {onRetry && (
        <div className={styles.action}>
          <Button size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
    </div>
  )
}
