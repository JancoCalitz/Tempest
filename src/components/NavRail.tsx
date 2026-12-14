import { ROUTES, ROUTE_LABELS, routeHref, type Route } from '../app/routes'
import { ROUTE_ICONS } from './routeIcons'
import styles from './NavRail.module.css'

interface NavProps {
  current: Route
  /** `rail` = vertical (desktop/tablet), `bar` = bottom navigation (mobile). */
  variant: 'rail' | 'bar'
}

export function NavRail({ current, variant }: NavProps) {
  return (
    <nav className={`${styles.nav} ${styles[variant]}`} aria-label="Sections">
      <ul>
        {ROUTES.map((route) => {
          const Icon = ROUTE_ICONS[route]
          const active = route === current
          return (
            <li key={route}>
              <a
                href={routeHref(route)}
                className={styles.link}
                aria-current={active ? 'page' : undefined}
              >
                <Icon />
                <span className={styles.label}>{ROUTE_LABELS[route]}</span>
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
