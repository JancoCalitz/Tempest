import type { ReactNode } from 'react'
import { Button } from './Button'
import styles from './States.module.css'

interface EmptyStateProps {
  title: string
  children?: ReactNode
  action?: ReactNode
}

/** Nothing to show yet — explain what will appear and how to get it. */
export function EmptyState({ title, children, action }: EmptyStateProps) {
  return (
    <div className={styles.state}>
      <h3 className={styles.title}>{title}</h3>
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
  message: string
  onRetry?: () => void
}

export function ErrorState({ title, message, onRetry }: ErrorStateProps) {
  return (
    <div className={`${styles.state} ${styles.error}`} role="alert">
      <h3 className={styles.title}>{title}</h3>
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
