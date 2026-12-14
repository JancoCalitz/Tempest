import { ROUTE_LABELS } from './app/routes'
import { useHashRoute } from './app/useHashRoute'
import { useLayout } from './app/useLayout'
import { AppShell } from './components/AppShell'

export default function App() {
  const [route] = useHashRoute()
  const layout = useLayout()

  return (
    <AppShell
      route={route}
      layout={layout}
      workspace={<p style={{ padding: '2rem' }}>{ROUTE_LABELS[route]}</p>}
      details={null}
    />
  )
}
