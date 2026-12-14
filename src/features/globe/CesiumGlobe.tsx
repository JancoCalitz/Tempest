import './cesiumBase'
import 'cesium/Build/Cesium/Widgets/CesiumWidget/CesiumWidget.css'
import {
  Cartesian3,
  CesiumWidget,
  Color,
  ImageryLayer,
  Ion,
  JulianDate,
  TileMapServiceImageryProvider,
  buildModuleUrl,
} from 'cesium'
import { useEffect, useRef } from 'react'
import { readIonToken, type ImageryStatus } from './imagery'
import styles from './CesiumGlobe.module.css'

export interface CesiumGlobeProps {
  onImageryStatus: (status: ImageryStatus) => void
}

/** Neutral opening view: the whole disc, not centred on any user location. */
const HOME = Cartesian3.fromDegrees(15, 15, 16_000_000)

function naturalEarth() {
  // Bundled with Cesium: works offline and needs no token.
  return ImageryLayer.fromProviderAsync(
    TileMapServiceImageryProvider.fromUrl(buildModuleUrl('Assets/Textures/NaturalEarthII')),
  )
}

/**
 * The CesiumJS globe. Imported lazily (Cesium is large) and owns the widget's
 * whole lifecycle: create on mount, destroy on unmount.
 */
export default function CesiumGlobe({ onImageryStatus }: CesiumGlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const creditsRef = useRef<HTMLDivElement>(null)
  // Latest callback without re-creating the widget when it changes.
  const statusRef = useRef(onImageryStatus)
  useEffect(() => {
    statusRef.current = onImageryStatus
  }, [onImageryStatus])

  useEffect(() => {
    const container = containerRef.current
    const credits = creditsRef.current
    if (!container || !credits) return

    const token = readIonToken(import.meta.env.VITE_CESIUM_ION_TOKEN)
    if (token) Ion.defaultAccessToken = token

    const baseLayer = token ? ImageryLayer.fromWorldImagery({}) : naturalEarth()

    const widget = new CesiumWidget(container, {
      baseLayer,
      creditContainer: credits,
      // No stars, sun or moon: the Earth is the subject.
      skyBox: false,
      scene3DOnly: true,
      // Render only when something changes — big saving on battery and GPU.
      requestRenderMode: true,
      maximumRenderTimeChange: Infinity,
      shouldAnimate: false,
    })

    const { scene, camera, clock } = widget
    scene.backgroundColor = Color.fromCssColorString('#0a0d12')
    // Real day/night shading from the current UTC time.
    scene.globe.enableLighting = true
    scene.globe.showGroundAtmosphere = true
    clock.currentTime = JulianDate.now()

    const controller = scene.screenSpaceCameraController
    controller.minimumZoomDistance = 25_000
    controller.maximumZoomDistance = 40_000_000

    camera.setView({ destination: HOME })

    if (token) {
      statusRef.current({ kind: 'loading' })
      baseLayer.readyEvent.addEventListener(() => statusRef.current({ kind: 'ion' }))
      baseLayer.errorEvent.addEventListener(() => {
        if (widget.isDestroyed()) return
        widget.imageryLayers.remove(baseLayer)
        widget.imageryLayers.add(naturalEarth(), 0)
        statusRef.current({ kind: 'fallback', reason: 'ion-error' })
      })
    } else {
      statusRef.current({ kind: 'fallback', reason: 'no-token' })
    }

    // Keep the terminator current while the page is open.
    const tick = window.setInterval(() => {
      clock.currentTime = JulianDate.now()
      scene.requestRender()
    }, 60_000)

    return () => {
      window.clearInterval(tick)
      if (!widget.isDestroyed()) widget.destroy()
    }
  }, [])

  return (
    <div className={styles.root}>
      <div
        ref={containerRef}
        className={styles.canvas}
        aria-label="Interactive globe. Drag to rotate, scroll or pinch to zoom."
        role="application"
      />
      <div ref={creditsRef} className={styles.credits} />
    </div>
  )
}
