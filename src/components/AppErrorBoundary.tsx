import { Component, type ReactNode } from 'react'
import { Button } from './Button'
import styles from './AppErrorBoundary.module.css'

/**
 * Last line of defence: an unexpected error anywhere in the app shows what
 * happened and a way out, instead of a blank page. Sections have their own
 * error states; this only catches what they cannot.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <main className={styles.page}>
        <div className={styles.box} role="alert">
          <h1 className={styles.title}>Tempest stopped working</h1>
          <p>
            Something unexpected went wrong in this page. Reloading usually fixes it. Your saved places and settings are
            kept in this browser and are not affected.
          </p>
          <p className={styles.detail}>{error.message}</p>
          <Button onClick={() => window.location.reload()}>Reload Tempest</Button>
        </div>
      </main>
    )
  }
}
