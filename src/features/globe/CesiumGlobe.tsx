import './cesiumBase'
import 'cesium/Build/Cesium/Widgets/CesiumWidget/CesiumWidget.css'
import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  CesiumWidget,
  Color,
  ImageryLayer,
  Ion,
  JulianDate,
  Math as CesiumMath,
  PointPrimitiveCollection,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  TileMapServiceImageryProvider,
  buildModuleUrl,
  type PointPrimitive,
} from 'cesium'
import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import { Button } from '../../components/Button'
import { MinusIcon, PlusIcon, ResetViewIcon } from '../../components/icons'
import type { GeoPoint } from '../../utils/geo'
import {
  MAX_HEIGHT,
  MIN_HEIGHT,
  flightDuration,
  prefersReducedMotion,
  rotationStep,
  selectionHeight,
  zoomStepHeight,
} from './camera'
import { readIonToken, type ImageryStatus } from './imagery'
import styles from './CesiumGlobe.module.css'

export interface CesiumGlobeProps {
  onImageryStatus: (status: ImageryStatus) => void
  selected: GeoPoint | null
  onSelect: (point: GeoPoint) => void
}

const SIGNAL = Color.fromCssColorString('#e8a33d')
const INK = Color.fromCssColorString('#0a0d12')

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
export default function CesiumGlobe({ onImageryStatus, selected, onSelect }: CesiumGlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const creditsRef = useRef<HTMLDivElement>(null)
  const widgetRef = useRef<CesiumWidget | null>(null)
  const markerRef = useRef<PointPrimitive | null>(null)
  // Latest callbacks without re-creating the widget when they change.
  const statusRef = useRef(onImageryStatus)
  const selectRef = useRef(onSelect)
  useEffect(() => {
    statusRef.current = onImageryStatus
    selectRef.current = onSelect
  }, [onImageryStatus, onSelect])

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
    controller.minimumZoomDistance = MIN_HEIGHT
    controller.maximumZoomDistance = MAX_HEIGHT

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

    // Selection marker: signal amber with a dark outline so it reads on land, sea and night side.
    const points = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection
    markerRef.current = points.add({
      show: false,
      position: Cartesian3.ZERO,
      pixelSize: 11,
      color: SIGNAL,
      outlineColor: INK,
      outlineWidth: 2,
    })

    // A click (not a drag — Cesium filters those out) selects the point under the cursor.
    const handler = new ScreenSpaceEventHandler(scene.canvas)
    handler.setInputAction((event: ScreenSpaceEventHandler.PositionedEvent) => {
      const hit = camera.pickEllipsoid(event.position, scene.globe.ellipsoid)
      if (!hit) return // clicked space, not the Earth
      const c = Cartographic.fromCartesian(hit)
      selectRef.current({
        lat: CesiumMath.toDegrees(c.latitude),
        lon: CesiumMath.toDegrees(c.longitude),
      })
    }, ScreenSpaceEventType.LEFT_CLICK)

    widgetRef.current = widget

    // Keep the terminator current while the page is open.
    const tick = window.setInterval(() => {
      clock.currentTime = JulianDate.now()
      scene.requestRender()
    }, 60_000)

    return () => {
      window.clearInterval(tick)
      handler.destroy()
      widgetRef.current = null
      markerRef.current = null
      if (!widget.isDestroyed()) widget.destroy()
    }
  }, [])

  // Reflect the selection: move the marker and fly the camera to it.
  useEffect(() => {
    const widget = widgetRef.current
    const marker = markerRef.current
    if (!widget || !marker) return
    if (!selected) {
      marker.show = false
      widget.scene.requestRender()
      return
    }
    marker.position = Cartesian3.fromDegrees(selected.lon, selected.lat)
    marker.show = true
    widget.camera.flyTo({
      destination: Cartesian3.fromDegrees(
        selected.lon,
        selected.lat,
        selectionHeight(widget.camera.positionCartographic.height),
      ),
      duration: flightDuration(),
    })
    widget.scene.requestRender()
  }, [selected])

  const zoom = (direction: 'in' | 'out') => {
    const widget = widgetRef.current
    if (!widget) return
    const { camera } = widget
    const here = camera.positionCartographic
    camera.flyTo({
      destination: Cartesian3.fromRadians(
        here.longitude,
        here.latitude,
        zoomStepHeight(here.height, direction),
      ),
      orientation: { heading: camera.heading, pitch: camera.pitch, roll: camera.roll },
      duration: prefersReducedMotion() ? 0 : 0.4,
    })
  }

  const resetView = () => {
    widgetRef.current?.camera.flyTo({ destination: HOME, duration: flightDuration() })
  }

  const rotate = (key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown') => {
    const widget = widgetRef.current
    if (!widget) return
    const { camera } = widget
    const step = rotationStep(camera.positionCartographic.height)
    // Arrow keys pan the view: ArrowLeft brings the land to the west into view.
    if (key === 'ArrowLeft') camera.rotateLeft(step)
    if (key === 'ArrowRight') camera.rotateRight(step)
    if (key === 'ArrowUp') camera.rotateDown(step)
    if (key === 'ArrowDown') camera.rotateUp(step)
    widget.scene.requestRender()
  }

  /** Keyboard equivalent of a click: select the point at the centre of the view. */
  const selectCentre = () => {
    const widget = widgetRef.current
    if (!widget) return
    const { canvas, globe } = widget.scene
    const centre = new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2)
    const hit = widget.camera.pickEllipsoid(centre, globe.ellipsoid)
    if (!hit) return
    const c = Cartographic.fromCartesian(hit)
    onSelect({ lat: CesiumMath.toDegrees(c.latitude), lon: CesiumMath.toDegrees(c.longitude) })
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown':
        rotate(e.key)
        break
      case '+':
      case '=':
        zoom('in')
        break
      case '-':
      case '_':
        zoom('out')
        break
      case 'Home':
      case '0':
        resetView()
        break
      case 'Enter':
      case ' ':
        selectCentre()
        break
      default:
        return
    }
    e.preventDefault()
  }

  const helpId = useId()

  return (
    <div className={styles.root}>
      <div
        ref={containerRef}
        className={styles.canvas}
        role="application"
        aria-roledescription="globe"
        aria-label="Interactive globe"
        aria-describedby={helpId}
        tabIndex={0}
        onKeyDown={onKeyDown}
      />
      <p id={helpId} className={styles.keyHelp}>
        Arrow keys rotate · + and − zoom · Enter selects the centre · Home resets the view
      </p>
      <div className={styles.controls} role="group" aria-label="Globe view">
        <Button icon variant="secondary" aria-label="Zoom in" onClick={() => zoom('in')}>
          <PlusIcon />
        </Button>
        <Button icon variant="secondary" aria-label="Zoom out" onClick={() => zoom('out')}>
          <MinusIcon />
        </Button>
        <Button icon variant="secondary" aria-label="Reset view" onClick={resetView}>
          <ResetViewIcon />
        </Button>
      </div>
      <div ref={creditsRef} className={styles.credits} />
    </div>
  )
}
