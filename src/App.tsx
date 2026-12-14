import { ROUTE_LABELS } from './app/routes'
import { useHashRoute } from './app/useHashRoute'
import { useLayout } from './app/useLayout'
import { AppShell } from './components/AppShell'
import { DetailPanel } from './components/DetailPanel'

export default function App() {
  const [route] = useHashRoute()
  const layout = useLayout()

  return (
    <AppShell
      route={route}
      layout={layout}
      workspace={<p style={{ padding: '2rem' }}>{ROUTE_LABELS[route]}</p>}
      details={
        <DetailPanel layout={layout} title={ROUTE_LABELS[route]}>
          <p>{ROUTE_LABELS[route]}</p>
        </DetailPanel>
      }
    />
  )
}
