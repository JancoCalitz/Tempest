import type { ReactNode } from 'react'
import type { Route } from '../app/routes'
import type { Layout } from '../app/useLayout'
import { NavRail } from './NavRail'
import { SearchField } from '../features/search/SearchField'
import type { Place } from '../types/weather'
import { TempestMark } from './icons'
import { UtcClock } from './UtcClock'
import styles from './AppShell.module.css'

interface AppShellProps {
  route: Route
  layout: Layout
  /** The main visual area (globe, layers). */
  workspace: ReactNode
  /** Overlays anchored to the bottom of the workspace, e.g. the timeline. */
  workspaceFooter?: ReactNode
  /** Detail panel / bottom sheet, already adapted to the layout. */
  details?: ReactNode
  /** Called when a place is chosen from search. */
  onPlaceChosen?: (place: Place) => void
}

export function AppShell({
  route,
  layout,
  workspace,
  workspaceFooter,
  details,
  onPlaceChosen,
}: AppShellProps) {
  const mobile = layout === 'mobile'

  return (
    <div className={styles.shell} data-layout={layout} data-panel={details ? 'on' : 'off'}>
      {!mobile && (
        <header className={styles.topbar}>
          <a className={styles.brand} href="#/explore">
            <TempestMark />
            <span>Tempest</span>
          </a>
          <SearchField onChosen={onPlaceChosen} />
          <div className={styles.topbarEnd}>
            <UtcClock />
          </div>
        </header>
      )}

      {!mobile && (
        <div className={styles.rail}>
          <NavRail current={route} variant="rail" />
        </div>
      )}

      <main className={styles.workspace} id="workspace">
        <h1 className="visually-hidden">Tempest</h1>
        {workspace}
        {mobile && (
          <div className={styles.floatingSearch}>
            <SearchField floating onChosen={onPlaceChosen} />
          </div>
        )}
        {workspaceFooter && <div className={styles.workspaceFooter}>{workspaceFooter}</div>}
      </main>

      {details}

      {mobile && (
        <div className={styles.bottomnav}>
          <NavRail current={route} variant="bar" />
        </div>
      )}
    </div>
  )
}
