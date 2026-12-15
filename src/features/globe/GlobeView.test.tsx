import { render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { imageryNote, readIonToken, type ImageryStatus } from './imagery'

const webgl = vi.hoisted(() => ({ available: true }))
vi.mock('./webgl', () => ({ hasWebGL: () => webgl.available }))

// Cesium needs real WebGL; stand in a component that reports a status.
const reported = vi.hoisted(() => ({ status: { kind: 'ion' } as ImageryStatus }))
vi.mock('./CesiumGlobe', () => ({
  default: function FakeGlobe({ onImageryStatus }: { onImageryStatus: (s: ImageryStatus) => void }) {
    useEffect(() => onImageryStatus(reported.status), [onImageryStatus])
    return <div data-testid="cesium" />
  },
}))

const { GlobeView: Bare } = await import('./GlobeView')
const GlobeView = () => (
  <SavedPlacesProvider>
    <SelectionProvider>
      <Bare />
    </SelectionProvider>
  </SavedPlacesProvider>
)

// The selected place is remembered between visits; each test starts fresh.
beforeEach(() => localStorage.clear())

describe('GlobeView', () => {
  it('explains when WebGL is unavailable instead of rendering a blank canvas', () => {
    webgl.available = false
    render(<GlobeView />)
    expect(screen.getByRole('alert')).toHaveTextContent('3D globe unavailable')
    webgl.available = true
  })

  it('loads the globe with no note when ion imagery is in use', async () => {
    reported.status = { kind: 'ion' }
    render(<GlobeView />)
    expect(await screen.findByTestId('cesium')).toBeInTheDocument()
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it('labels the low-resolution fallback and says why', async () => {
    reported.status = { kind: 'fallback', reason: 'no-token' }
    render(<GlobeView />)
    expect(await screen.findByRole('note')).toHaveTextContent(
      'Low-resolution base map (Natural Earth II): no Cesium ion token is configured.',
    )
  })
})

describe('imagery helpers', () => {
  it.each([
    [undefined, null],
    ['', null],
    ['   ', null],
    [' abc ', 'abc'],
  ])('readIonToken(%j) → %j', (raw, expected) => {
    expect(readIonToken(raw)).toBe(expected)
  })

  it('only annotates fallback imagery', () => {
    expect(imageryNote({ kind: 'ion' })).toBeNull()
    expect(imageryNote({ kind: 'loading' })).toBeNull()
    expect(imageryNote({ kind: 'fallback', reason: 'ion-error' })).toMatch(/did not accept/)
  })
})
