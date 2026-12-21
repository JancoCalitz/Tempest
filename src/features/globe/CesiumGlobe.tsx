import './cesiumBase'
import 'cesium/Build/Cesium/Widgets/CesiumWidget/CesiumWidget.css'
import {
  ArcType,
  Cartesian2,
  Cartesian3,
  Cartographic,
  CesiumWidget,
  EllipsoidSurfaceAppearance,
  Color,
  Credit,
  ColorGeometryInstanceAttribute,
  GeometryInstance,
  ImageryLayer,
  Ion,
  JulianDate,
  Material,
  Math as CesiumMath,
  PerInstanceColorAppearance,
  PolygonGeometry,
  PolygonHierarchy,
  PolylineColorAppearance,
  PolylineGeometry,
  PointPrimitiveCollection,
  Primitive,
  Rectangle,
  RectangleGeometry,
  RectangleOutlineGeometry,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  TileMapServiceImageryProvider,
  UrlTemplateImageryProvider,
  buildModuleUrl,
  type PointPrimitive,
} from 'cesium'
import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import { Button } from '../../components/Button'
import { MinusIcon, PlusIcon, ResetViewIcon } from '../../components/icons'
import type { GeoPoint } from '../../utils/geo'
import type { GlobeOverlay } from '../layers/overlay'
import type { ImageTiles } from './imageTiles'
import { QUALITY_SETTINGS, type GlobeQuality } from './globeQuality'
import {
  MAX_HEIGHT,
  MIN_HEIGHT,
  FOCUS_HEIGHT,
  LAYER_MIN_HEIGHT,
  flightDuration,
  gridBox,
  markerHeight,
  prefersReducedMotion,
  rotationStep,
  selectionHeight,
  zoomStepHeight,
  type GlobeFocus,
} from './camera'
import { readIonToken, type ImageryStatus } from './imagery'
import styles from './CesiumGlobe.module.css'

export interface CesiumGlobeProps {
  onImageryStatus: (status: ImageryStatus) => void
  /** `origin` decides how far the camera comes in: close for a search, regional for a globe tap. */
  selected: (GeoPoint & { origin?: 'search' | 'globe' | 'device'; detail?: 'suburb' | 'address' }) | null
  /** What is shown around the selection, which sets how close is still useful. */
  focus?: GlobeFocus
  onSelect: (point: GeoPoint) => void
  /** Active forecast layer at the selected valid time, if any. */
  overlay?: GlobeOverlay | null
  /** Image-tile layer (rain now, satellite) at the chosen frame, if any. */
  tiles?: ImageTiles | null
  /** Official warning areas as [lon, lat] rings, outlined on the globe. */
  warningAreas?: number[][][] | null
  /** Saved places, drawn as small neutral markers. */
  saved?: GeoPoint[]
  /** Rendering detail; reduced suits weaker or battery-limited devices. */
  quality?: GlobeQuality
}

const SIGNAL = Color.fromCssColorString('#e8a33d')
const INK = Color.fromCssColorString('#0a0d12')
const SAVED = Color.fromCssColorString('#a4aebb')
const COVERAGE_LINE = Color.fromCssColorString('#a9b4c2').withAlpha(0.9)
/** --danger: official warning areas, kept apart from every data colour by its outline. */
const WARNING = Color.fromCssColorString('#ef7a62')

/** The overlay floats just above the ellipsoid so they never z-fight with imagery. */
const OVERLAY_HEIGHT = 1_000
/** Warning areas float just above the layer overlay. */
const WARNING_HEIGHT = 1_500

function rasterCanvas(overlay: GlobeOverlay): HTMLCanvasElement {
  const { width, height, data } = overlay.raster
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
  return canvas
}

/**
 * The layer image as a material. Not Material.fromType('Image'): its extra
 * uniforms make Cesium test `instanceof OffscreenCanvas`, which throws where
 * OffscreenCanvas doesn't exist (Safari before 16.4). One image uniform only.
 */
function rasterMaterial(image: HTMLCanvasElement): Material {
  return new Material({
    fabric: {
      uniforms: { image },
      source: `czm_material czm_getMaterial(czm_materialInput materialInput) {
  czm_material material = czm_getDefaultMaterial(materialInput);
  vec4 colour = texture(image, materialInput.st);
  material.diffuse = colour.rgb;
  material.alpha = colour.a;
  return material;
}`,
    },
    translucent: true,
  })
}

function overlayRectangle({ west, south, east, north }: GlobeOverlay['bounds']): Rectangle {
  return Rectangle.fromDegrees(west, south, east, north)
}

function overlayPrimitives(overlay: GlobeOverlay): { fill: Primitive; outline: Primitive } {
  const rectangle = overlayRectangle(overlay.bounds)
  // One textured rectangle: the smoothed image, north edge up.
  const fill = new Primitive({
    geometryInstances: new GeometryInstance({
      geometry: new RectangleGeometry({
        rectangle,
        height: OVERLAY_HEIGHT,
        vertexFormat: EllipsoidSurfaceAppearance.VERTEX_FORMAT,
      }),
    }),
    appearance: new EllipsoidSurfaceAppearance({
      flat: true,
      translucent: true,
      aboveGround: true,
      material: rasterMaterial(rasterCanvas(overlay)),
    }),
    // Synchronous: a timeline step must show the new hour immediately.
    asynchronous: false,
  })
  const outline = new Primitive({
    geometryInstances: new GeometryInstance({
      geometry: new RectangleOutlineGeometry({ rectangle, height: OVERLAY_HEIGHT }),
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

export default function CesiumGlobe({
  onImageryStatus,
  selected,
  onSelect,
  overlay = null,
  tiles = null,
  warningAreas = null,
  saved = NO_SAVED,
  quality = 'standard',
  focus = 'place',
}: CesiumGlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const creditsRef = useRef<HTMLDivElement>(null)
  const widgetRef = useRef<CesiumWidget | null>(null)
  const markerRef = useRef<PointPrimitive | null>(null)
  const overlayRef = useRef<Primitive[]>([])
  const savedRef = useRef<PointPrimitiveCollection | null>(null)
  /** Image-tile layers, oldest first; the last is the current frame. */
  const tileLayersRef = useRef<ImageryLayer[]>([])
  const tileUrlRef = useRef<string | null>(null)
  const warningRef = useRef<Primitive[]>([])
  /** The place and focus the camera last flew for, so only a change moves it. */
  const flownRef = useRef<{ place: string; focus: GlobeFocus } | null>(null)
  /** Height the markers now float at, and whether a layer or warning areas are under them. */
  const markerHeightRef = useRef(markerHeight(MAX_HEIGHT))
  const layeredRef = useRef(false)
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

    // Markers come down with the camera, so they stay on their spot at street level.
    scene.preRender.addEventListener(() => {
      const height = markerHeight(camera.positionCartographic.height, layeredRef.current)
      if (Math.abs(height / markerHeightRef.current - 1) < 0.05) return
      markerHeightRef.current = height
      const lift = (p: PointPrimitive, h: number) => {
        const c = Cartographic.fromCartesian(p.position)
        p.position = Cartesian3.fromRadians(c.longitude, c.latitude, h)
      }
      if (markerRef.current?.show) lift(markerRef.current, height)
      const others = savedRef.current
      if (others) for (let i = 0; i < others.length; i++) lift(others.get(i), height * 0.8)
    })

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
      tileLayersRef.current = []
      tileUrlRef.current = null
      warningRef.current = []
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
  const overlayBoundsRef = useRef<string>('')
  useEffect(() => {
    const widget = widgetRef.current
    if (!widget) return
    const { primitives } = widget.scene
    const bounds = overlay ? JSON.stringify(overlay.bounds) : ''
    const [fill] = overlayRef.current
    if (overlay && fill && bounds === overlayBoundsRef.current) {
      // Same area, new hour: swap the image in place so the layer never blinks out.
      ;(fill.appearance.material as Material).uniforms.image = rasterCanvas(overlay)
    } else {
      for (const p of overlayRef.current) primitives.remove(p)
      overlayRef.current = []
      if (overlay) {
        const built = overlayPrimitives(overlay)
        // Index 0: beneath the marker collection.
        primitives.add(built.fill, 0)
        primitives.add(built.outline, 1)
        overlayRef.current = [built.fill, built.outline]
      }
    }
    overlayBoundsRef.current = bounds
    widget.scene.requestRender()
    // The texture uploads on the first render; draw once more to show it.
    const frame = requestAnimationFrame(() => {
      if (!widget.isDestroyed()) widget.scene.requestRender()
    })
    return () => cancelAnimationFrame(frame)
  }, [overlay])

  // Official warning areas: a faint fill and a solid outline above every layer.
  useEffect(() => {
    const widget = widgetRef.current
    if (!widget) return
    const { primitives } = widget.scene
    for (const p of warningRef.current) primitives.remove(p)
    warningRef.current = []
    if (warningAreas && warningAreas.length > 0) {
      const hierarchy = (ring: number[][]) => new PolygonHierarchy(Cartesian3.fromDegreesArray(ring.flat()))
      const fill = new Primitive({
        geometryInstances: warningAreas.map(
          (ring) =>
            new GeometryInstance({
              geometry: new PolygonGeometry({
                polygonHierarchy: hierarchy(ring),
                height: WARNING_HEIGHT,
                vertexFormat: PerInstanceColorAppearance.FLAT_VERTEX_FORMAT,
              }),
              attributes: { color: ColorGeometryInstanceAttribute.fromColor(WARNING.withAlpha(0.14)) },
            }),
        ),
        appearance: new PerInstanceColorAppearance({ flat: true, translucent: true }),
        asynchronous: false,
      })
      const outline = new Primitive({
        geometryInstances: warningAreas.map(
          (ring) =>
            new GeometryInstance({
              geometry: new PolylineGeometry({
                positions: Cartesian3.fromDegreesArrayHeights(ring.flatMap(([lon, lat]) => [lon, lat, WARNING_HEIGHT])),
                width: 2,
                arcType: ArcType.GEODESIC,
              }),
              attributes: { color: ColorGeometryInstanceAttribute.fromColor(WARNING) },
            }),
        ),
        appearance: new PolylineColorAppearance({ translucent: false }),
        asynchronous: false,
      })
      // Above the layer overlay, beneath the marker collections.
      primitives.add(fill, 0)
      primitives.add(outline, 1)
      warningRef.current = [fill, outline]
    }
    widget.scene.requestRender()
  }, [warningAreas])

  // Image tiles: add the new frame on top and drop the older ones once its
  // tiles have arrived, so stepping frames never flashes an empty globe.
  useEffect(() => {
    const widget = widgetRef.current
    if (!widget) return
    const { imageryLayers, scene } = widget
    const layers = tileLayersRef.current
    const current = layers.at(-1)
    const remove = (keep: ImageryLayer[]) => {
      for (const l of tileLayersRef.current) if (!keep.includes(l)) imageryLayers.remove(l, true)
      tileLayersRef.current = keep
    }
    if (!tiles) {
      tileUrlRef.current = null
      remove([])
      scene.requestRender()
      return
    }
    const url = tiles.url
    if (current && tileUrlRef.current === url) {
      current.alpha = tiles.opacity
      scene.requestRender()
      return
    }
    const layer = new ImageryLayer(
      new UrlTemplateImageryProvider({ url, maximumLevel: tiles.maximumLevel, credit: new Credit(tiles.credit) }),
      { alpha: tiles.opacity },
    )
    imageryLayers.add(layer)
    tileUrlRef.current = url
    // While playing fast, keep only the frame on screen and the new one.
    remove([...(current ? [current] : []), layer])
    const settle = scene.globe.tileLoadProgressEvent.addEventListener((queued: number) => {
      if (queued === 0 && tileLayersRef.current.at(-1) === layer) {
        remove([layer])
        scene.requestRender()
      }
    })
    scene.requestRender()
    return settle
  }, [tiles])

  useEffect(() => {
    const widget = widgetRef.current
    const points = savedRef.current
    if (!widget || !points) return
    points.removeAll()
    for (const p of saved) {
      points.add({
        position: Cartesian3.fromDegrees(p.lon, p.lat, markerHeightRef.current * 0.8),
        pixelSize: 7,
        color: SAVED,
        outlineColor: INK,
        outlineWidth: 1.5,
      })
    }
    widget.scene.requestRender()
  }, [saved])

  // Layers show nothing finer than a city, and float above street level: keep the camera over them.
  const layered = focus !== 'place' || !!warningAreas?.length
  useEffect(() => {
    layeredRef.current = layered
    const widget = widgetRef.current
    if (!widget) return
    const { camera, scene } = widget
    scene.screenSpaceCameraController.minimumZoomDistance = layered ? LAYER_MIN_HEIGHT : MIN_HEIGHT
    const here = camera.positionCartographic
    if (layered && here.height < LAYER_MIN_HEIGHT) {
      camera.flyTo({ destination: Cartesian3.fromRadians(here.longitude, here.latitude, LAYER_MIN_HEIGHT), duration: flightDuration() })
    }
    scene.requestRender()
  }, [layered])

  // Reflect the selection: move the marker, and fly the camera to it, as close as what is shown is useful.
  useEffect(() => {
    const widget = widgetRef.current
    const marker = markerRef.current
    if (!widget || !marker) return
    if (!selected) {
      marker.show = false
      flownRef.current = null
      widget.scene.requestRender()
      return
    }
    marker.position = Cartesian3.fromDegrees(selected.lon, selected.lat, markerHeightRef.current)
    marker.show = true
    widget.scene.requestRender()

    const place = `${selected.lat},${selected.lon}`
    const last = flownRef.current
    flownRef.current = { place, focus }
    const moved = last?.place !== place
    if (!moved && last?.focus === focus) return
    const { camera } = widget
    const from = camera.positionCartographic.height

    // A tap on the globe only brings a distant view in: the user is already looking where they want.
    if (moved && selected.origin === 'globe') {
      const to = selectionHeight(from, 'globe')
      camera.flyTo({ destination: Cartesian3.fromDegrees(selected.lon, selected.lat, to), duration: flightDuration(from, to) })
      return
    }
    if (focus === 'grid') {
      // Fit the whole forecast block to the screen, whatever its shape.
      const b = gridBox(selected.lat, selected.lon)
      camera.flyTo({ destination: Rectangle.fromDegrees(b.west, b.south, b.east, b.north), duration: flightDuration(from, 1_500_000) })
      return
    }
    // A new place comes in close; a new layer over the same place only pulls out if the view is too close for it.
    const to = moved ? selectionHeight(from, selected.origin, focus, selected.detail) : Math.max(from, FOCUS_HEIGHT[focus])
    if (!moved && to === from) return
    camera.flyTo({ destination: Cartesian3.fromDegrees(selected.lon, selected.lat, to), duration: flightDuration(from, to) })
  }, [selected, focus])

  const zoom = (direction: 'in' | 'out') => {
    const widget = widgetRef.current
    if (!widget) return
    const { camera } = widget
    const here = camera.positionCartographic
    camera.flyTo({
      destination: Cartesian3.fromRadians(
        here.longitude,
        here.latitude,
        zoomStepHeight(here.height, direction, layered ? LAYER_MIN_HEIGHT : MIN_HEIGHT),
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
