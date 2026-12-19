import { Component, lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from 'react'
import { useSavedPlaces } from '../../app/savedPlacesContext'
import { useSelection } from '../../app/selectionContext'
import { ErrorState, LoadingState } from '../../components/States'
import type { GeoPoint } from '../../utils/geo'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import { LayerKey } from '../layers/LayerKey'
import { useLayers } from '../layers/layersContext'
import { buildOverlay } from '../layers/overlay'
import { tileTemplate } from '../../services/librewxr'
import { RAIN_CREDIT, RAIN_MAX_LEVEL, SATELLITE_CREDIT, SATELLITE_MAX_LEVEL, type ImageTiles } from './imageTiles'
import type { GlobeFocus } from './camera'
import { imageryNote, type ImageryStatus } from './imagery'
import { useGlobeQuality } from './globeQuality'
import { hasWebGL } from './webgl'
import styles from './GlobeView.module.css'

const CesiumGlobe = lazy(() => import('./CesiumGlobe'))

/**
 * Workspace entry point for the globe: checks WebGL, lazy-loads Cesium,
 * and turns any failure into an explicit message instead of a blank canvas.
 */
export function GlobeView() {
  const [webgl] = useState(hasWebGL)
  const [imagery, setImagery] = useState<ImageryStatus>({ kind: 'loading' })
  const quality = useGlobeQuality()
  const { selected, select } = useSelection()
  const { places } = useSavedPlaces()
  const selectPoint = useCallback((p: GeoPoint) => select({ ...p, origin: 'globe' }), [select])
  const { active, image, grid, imagery: frames, timeIndex, opacity, lightning, warningAreas } = useLayers()
  const field = grid.status === 'ready' ? grid.field : null
  const overlay = useMemo(
    () => (active && field ? buildOverlay(active, field, timeIndex, opacity) : null),
    [active, field, timeIndex, opacity],
  )
  const frame = image && frames.status === 'ready' ? frames.frames[timeIndex] : null
  const tiles = useMemo<ImageTiles | null>(
    () =>
      image && frame
        ? {
            url: tileTemplate(frame, { lightning: image.product === 'rain' && lightning }),
            opacity,
            maximumLevel: image.product === 'rain' ? RAIN_MAX_LEVEL : SATELLITE_MAX_LEVEL,
            credit: image.product === 'rain' ? RAIN_CREDIT : SATELLITE_CREDIT,
          }
        : null,
    [image, frame, lightning, opacity],
  )

  // How close the camera should come: a forecast layer is framed whole, images stop where they blur.
  const focus: GlobeFocus = active ? 'grid' : image ? (image.product === 'rain' ? 'rain' : 'satellite') : 'place'

  const areas = useMemo(
    () => (warningAreas.status === 'ready' ? warningAreas.copy.alerts.flatMap((a) => a.polygons) : null),
    [warningAreas],
  )

  if (!webgl) {
    return (
      <WorkspaceMessage>
        <ErrorState
          level={2}
          title="3D globe unavailable"
          message="This browser or device does not support WebGL, which the globe needs. Try an up-to-date browser, or check that hardware acceleration is turned on."
        />
      </WorkspaceMessage>
    )
  }

  const note = imageryNote(imagery)

  return (
    <GlobeErrorBoundary>
      <Suspense
        fallback={
          <WorkspaceMessage>
            <LoadingState label="Loading globe" />
          </WorkspaceMessage>
        }
      >
        <CesiumGlobe onImageryStatus={setImagery} selected={selected} focus={focus} onSelect={selectPoint} overlay={overlay} tiles={tiles} warningAreas={areas} saved={places} quality={quality} />
        <div className={styles.overlays}>
          {note && (
            <p className={styles.note} role="note">
              {note}
            </p>
          )}
          <LayerKey />
        </div>
      </Suspense>
    </GlobeErrorBoundary>
  )
}

/**
 * The globe, kept mounted once a globe section has been visited, and only hidden
 * in the others. Returning to the globe is instant and keeps the camera.
 */
export function PersistentGlobe({ visible }: { visible: boolean }) {
  const [wanted, setWanted] = useState(visible)
  // Mount on first need (state adjusted during render); never unmount afterwards.
  if (visible && !wanted) setWanted(true)
  if (!wanted) return null
  return (
    <div className={styles.host} hidden={!visible}>
      <GlobeView />
    </div>
  )
}

class GlobeErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <WorkspaceMessage>
          <ErrorState
            level={2}
            title="The globe failed to start"
            message="The 3D engine could not be initialised. Reloading the page usually fixes this; if it persists, your graphics driver may be blocking WebGL."
            onRetry={() => window.location.reload()}
          />
        </WorkspaceMessage>
      )
    }
    return this.props.children
  }
}
