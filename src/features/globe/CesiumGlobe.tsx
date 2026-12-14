import './cesiumBase'
import 'cesium/Build/Cesium/Widgets/CesiumWidget/CesiumWidget.css'
import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  CesiumWidget,
  Color,
  ColorGeometryInstanceAttribute,
  GeometryInstance,
  ImageryLayer,
  Ion,
  JulianDate,
  Math as CesiumMath,
  PerInstanceColorAppearance,
  PointPrimitiveCollection,
  Primitive,
  Rectangle,
  RectangleGeometry,
  RectangleOutlineGeometry,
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
import type { GlobeOverlay } from '../layers/overlay'
import { QUALITY_SETTINGS, type GlobeQuality } from './globeQuality'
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
  /** Active forecast layer at the selected valid time, if any. */
  overlay?: GlobeOverlay | null
  /** Saved places, drawn as small neutral markers. */
  saved?: GeoPoint[]
  /** Rendering detail; reduced suits weaker or battery-limited devices. */
  quality?: GlobeQuality
}

const SIGNAL = Color.fromCssColorString('#e8a33d')
const INK = Color.fromCssColorString('#0a0d12')
const SAVED = Color.fromCssColorString('#a4aebb')
const COVERAGE_LINE = Color.fromCssColorString('#a9b4c2').withAlpha(0.9)

/** Overlay cells float just above the ellipsoid so they never z-fight with imagery. */
const OVERLAY_HEIGHT = 1_000
/** Markers sit above the overlay so a filled cell never hides them; the selection on top. */
const MARKER_HEIGHT = 2_500
const SAVED_HEIGHT = 2_000

function overlayPrimitives(overlay: GlobeOverlay): { fill: Primitive; outline: Primitive } {
  const instances = overlay.cells.flatMap((c, i) => {
    const css = overlay.colors[i]
    if (!css) return []
    return [
      new GeometryInstance({
        geometry: new RectangleGeometry({
          // Contiguous cells: hairline gaps alias into stray lines when zoomed out.
          rectangle: Rectangle.fromDegrees(c.west, c.south, c.east, c.north),
          height: OVERLAY_HEIGHT,
          vertexFormat: PerInstanceColorAppearance.FLAT_VERTEX_FORMAT,
        }),
        attributes: {
          color: ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString(css).withAlpha(overlay.opacity)),
        },
      }),
    ]
  })
  const fill = new Primitive({
    geometryInstances: instances,
    appearance: new PerInstanceColorAppearance({ flat: true, translucent: true }),
    // Synchronous: a timeline step must show the new hour immediately.
    asynchronous: false,
  })
  const { west, south, east, north } = overlay.bounds
  const outline = new Primitive({
    geometryInstances: new GeometryInstance({
      geometry: new RectangleOutlineGeometry({
        rectangle: Rectangle.fromDegrees(west, south, east, north),
        height: OVERLAY_HEIGHT,
      }),
      attributes: { color: ColorGeometryInstanceAttribute.fromColor(COVERAGE_LINE) },
    }),
    appearance: new PerInstanceColorAppearance({ flat: true, translucent: true }),
    asynchronous: false,
  })
  return { fill, outline }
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
const NO_SAVED: GeoPoint[] = []

export default function CesiumGlobe({ onImageryStatus, selected, onSelect, overlay = null, saved = NO_SAVED, quality = 'standard' }: CesiumGlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const creditsRef = useRef<HTMLDivElement>(null)
  const widgetRef = useRef<CesiumWidget | null>(null)
  const markerRef = useRef<PointPrimitive | null>(null)
  const overlayRef = useRef<Primitive[]>([])
  const savedRef = useRef<PointPrimitiveCollection | null>(null)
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

    // Saved places first, so the selection marker draws over them.
    savedRef.current = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection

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
      overlayRef.current = []
      savedRef.current = null
      if (!widget.isDestroyed()) widget.destroy()
    }
  }, [])

  // Rendering detail can change at any time from the settings panel.
  useEffect(() => {
    const widget = widgetRef.current
    if (!widget) return
    const q = QUALITY_SETTINGS[quality]
    const { scene } = widget
    widget.resolutionScale = q.resolutionScale
    scene.globe.maximumScreenSpaceError = q.maximumScreenSpaceError
    scene.msaaSamples = q.msaaSamples
    scene.globe.enableLighting = q.shading
    scene.globe.showGroundAtmosphere = q.shading
    if (scene.skyAtmosphere) scene.skyAtmosphere.show = q.shading
    scene.requestRender()
  }, [quality])

  // Redraw the layer whenever its data, valid time or opacity changes.
  useEffect(() => {
    const widget = widgetRef.current
    if (!widget) return
    const { primitives } = widget.scene
    for (const p of overlayRef.current) primitives.remove(p)
    overlayRef.current = []
    if (overlay) {
      const { fill, outline } = overlayPrimitives(overlay)
      // Index 0: beneath the marker collection.
      primitives.add(fill, 0)
      primitives.add(outline, 1)
      overlayRef.current = [fill, outline]
    }
    widget.scene.requestRender()
  }, [overlay])

  useEffect(() => {
    const widget = widgetRef.current
    const points = savedRef.current
    if (!widget || !points) return
    points.removeAll()
    for (const p of saved) {
      points.add({
        position: Cartesian3.fromDegrees(p.lon, p.lat, SAVED_HEIGHT),
        pixelSize: 7,
        color: SAVED,
        outlineColor: INK,
        outlineWidth: 1.5,
      })
    }
    widget.scene.requestRender()
  }, [saved])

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
    marker.position = Cartesian3.fromDegrees(selected.lon, selected.lat, MARKER_HEIGHT)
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
