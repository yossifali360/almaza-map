import maplibregl, { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'

type Corners = [[number, number], [number, number], [number, number], [number, number]]

type Props = {
  map: MapLibreMap | null
  file: File | null
  opacity: number
  adjusting: boolean
  /** Increment to re-anchor the overlay to the current viewport. */
  fitKey?: number
}

const SOURCE = 'trace-overlay'
const LAYER = 'trace-overlay'
const GIZMO = 'trace-gizmo'
const GIZMO_LAYER_IDS = [
  'trace-gizmo-fill',
  'trace-gizmo-outline',
  'trace-gizmo-rotate-arm',
  'trace-gizmo-corners',
  'trace-gizmo-rotate',
] as const

function emptyFc(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] }
}

function viewCorners(map: MapLibreMap): Corners {
  const b = map.getBounds()
  const west = b.getWest()
  const east = b.getEast()
  const north = b.getNorth()
  const south = b.getSouth()
  const mx = (east - west) * 0.15
  const my = (north - south) * 0.15
  return [
    [west + mx, north - my],
    [east - mx, north - my],
    [east - mx, south + my],
    [west + mx, south + my],
  ]
}

function centerOf(c: Corners): [number, number] {
  return [
    (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4,
    (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4,
  ]
}

function rotateHandle(c: Corners): [number, number] {
  const mid: [number, number] = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2]
  const center = centerOf(c)
  return [center[0] + (mid[0] - center[0]) * 1.2, center[1] + (mid[1] - center[1]) * 1.2]
}

/**
 * Georeferenced local image overlay (blob URL, no backend).
 * Stays fixed in lng/lat when you pan/zoom. Adjust mode: drag / resize / rotate.
 */
export function MapTraceOverlay({ map, file, opacity, adjusting, fitKey = 0 }: Props) {
  const urlRef = useRef<string | null>(null)
  const cornersRef = useRef<Corners | null>(null)
  const dragRef = useRef<{
    mode: 'move' | 'resize' | 'rotate'
    start: [number, number]
    corners: Corners
    center: [number, number]
    startAngle: number
    startDist: number
  } | null>(null)

  function syncGizmo() {
    if (!map?.getSource(GIZMO)) return
    const src = map.getSource(GIZMO) as maplibregl.GeoJSONSource
    const c = cornersRef.current
    if (!c || !adjusting) {
      src.setData(emptyFc())
      return
    }
    const midTop: [number, number] = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2]
    const rot = rotateHandle(c)
    src.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { kind: 'frame' },
          geometry: { type: 'Polygon', coordinates: [[...c, c[0]]] },
        },
        {
          type: 'Feature',
          properties: { kind: 'rotate-arm' },
          geometry: { type: 'LineString', coordinates: [midTop, rot] },
        },
        { type: 'Feature', properties: { kind: 'rotate' }, geometry: { type: 'Point', coordinates: rot } },
        ...c.map((pt, i) => ({
          type: 'Feature' as const,
          properties: { kind: 'corner', index: i },
          geometry: { type: 'Point' as const, coordinates: pt },
        })),
      ],
    })
  }

  function applyCorners(corners: Corners) {
    cornersRef.current = corners
    const img = map?.getSource(SOURCE) as maplibregl.ImageSource | undefined
    img?.setCoordinates(corners)
    syncGizmo()
  }

  function ensureGizmoLayers() {
    if (!map || map.getSource(GIZMO)) return
    map.addSource(GIZMO, { type: 'geojson', data: emptyFc() })
    map.addLayer({
      id: 'trace-gizmo-fill',
      type: 'fill',
      source: GIZMO,
      filter: ['==', ['get', 'kind'], 'frame'],
      paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.08 },
    })
    map.addLayer({
      id: 'trace-gizmo-outline',
      type: 'line',
      source: GIZMO,
      filter: ['==', ['get', 'kind'], 'frame'],
      paint: { 'line-color': '#38bdf8', 'line-width': 2, 'line-dasharray': [2, 1] },
    })
    map.addLayer({
      id: 'trace-gizmo-rotate-arm',
      type: 'line',
      source: GIZMO,
      filter: ['==', ['get', 'kind'], 'rotate-arm'],
      paint: { 'line-color': '#fbb03b', 'line-width': 1.5 },
    })
    map.addLayer({
      id: 'trace-gizmo-corners',
      type: 'circle',
      source: GIZMO,
      filter: ['==', ['get', 'kind'], 'corner'],
      paint: {
        'circle-radius': 6,
        'circle-color': '#fff',
        'circle-stroke-color': '#38bdf8',
        'circle-stroke-width': 2,
      },
    })
    map.addLayer({
      id: 'trace-gizmo-rotate',
      type: 'circle',
      source: GIZMO,
      filter: ['==', ['get', 'kind'], 'rotate'],
      paint: {
        'circle-radius': 7,
        'circle-color': '#fbb03b',
        'circle-stroke-color': '#fff',
        'circle-stroke-width': 2,
      },
    })
  }

  function removeOverlayLayers() {
    if (!map) return
    for (const id of [...GIZMO_LAYER_IDS, LAYER]) {
      if (map.getLayer(id)) map.removeLayer(id)
    }
    if (map.getSource(SOURCE)) map.removeSource(SOURCE)
    if (map.getSource(GIZMO)) map.removeSource(GIZMO)
    cornersRef.current = null
  }

  // Load / clear file as georeferenced MapLibre image
  useEffect(() => {
    if (!map) return

    removeOverlayLayers()
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }
    if (!file) return

    const url = URL.createObjectURL(file)
    urlRef.current = url
    const corners = viewCorners(map)
    cornersRef.current = corners

    const add = () => {
      if (!map.getStyle()) return
      if (map.getSource(SOURCE)) return
      map.addSource(SOURCE, { type: 'image', url, coordinates: corners })
      // Above basemap, under (or with) vectors — keep visible under gizmos
      const before = map.getLayer('existing-fill') ? 'existing-fill' : undefined
      map.addLayer(
        {
          id: LAYER,
          type: 'raster',
          source: SOURCE,
          paint: { 'raster-opacity': opacity / 100 },
        },
        before,
      )
      ensureGizmoLayers()
      syncGizmo()
    }

    if (map.isStyleLoaded()) add()
    else map.once('load', add)

    return () => {
      removeOverlayLayers()
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current)
        urlRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, file])

  useEffect(() => {
    if (!map?.getLayer(LAYER)) return
    map.setPaintProperty(LAYER, 'raster-opacity', opacity / 100)
  }, [map, opacity])

  useEffect(() => {
    syncGizmo()
  }, [map, adjusting, file])

  useEffect(() => {
    if (!map || !file || !fitKey || !map.getSource(SOURCE)) return
    applyCorners(viewCorners(map))
  }, [fitKey, map, file])

  // Drag / resize / rotate in geographic space
  useEffect(() => {
    if (!map || !file) return

    const onDown = (e: maplibregl.MapMouseEvent) => {
      if (!adjusting || !cornersRef.current || e.originalEvent.button !== 0) return
      const layers = GIZMO_LAYER_IDS.filter((id) => map.getLayer(id))
      if (!layers.length) return
      const hits = map.queryRenderedFeatures(e.point, { layers: [...layers] })
      if (!hits.length) return
      const kind = String(hits[0].properties?.kind ?? '')
      const c = cornersRef.current
      const center = centerOf(c)
      const start: [number, number] = [e.lngLat.lng, e.lngLat.lat]
      const mode: 'move' | 'resize' | 'rotate' =
        kind === 'rotate' || kind === 'rotate-arm' ? 'rotate' : kind === 'corner' ? 'resize' : 'move'
      const ci = Number(hits[0].properties?.index ?? 0)
      dragRef.current = {
        mode,
        start,
        corners: [
          [...c[0]] as [number, number],
          [...c[1]] as [number, number],
          [...c[2]] as [number, number],
          [...c[3]] as [number, number],
        ],
        center,
        startAngle: Math.atan2(start[0] - center[0], start[1] - center[1]),
        startDist: Math.hypot(c[ci][0] - center[0], c[ci][1] - center[1]),
      }
      map.dragPan.disable()
      e.preventDefault()
    }

    const onMove = (e: maplibregl.MapMouseEvent) => {
      const d = dragRef.current
      if (!d) return
      const cur: [number, number] = [e.lngLat.lng, e.lngLat.lat]
      if (d.mode === 'move') {
        const dLng = cur[0] - d.start[0]
        const dLat = cur[1] - d.start[1]
        applyCorners(
          d.corners.map((p) => [p[0] + dLng, p[1] + dLat] as [number, number]) as Corners,
        )
        return
      }
      if (d.mode === 'resize') {
        const dist = Math.hypot(cur[0] - d.center[0], cur[1] - d.center[1])
        const scale = Math.max(0.05, Math.min(20, d.startDist > 0 ? dist / d.startDist : 1))
        applyCorners(
          d.corners.map(
            (p) =>
              [
                d.center[0] + (p[0] - d.center[0]) * scale,
                d.center[1] + (p[1] - d.center[1]) * scale,
              ] as [number, number],
          ) as Corners,
        )
        return
      }
      const ang = Math.atan2(cur[0] - d.center[0], cur[1] - d.center[1])
      const delta = ang - d.startAngle
      const cos = Math.cos(delta)
      const sin = Math.sin(delta)
      applyCorners(
        d.corners.map((p) => {
          const dx = p[0] - d.center[0]
          const dy = p[1] - d.center[1]
          return [d.center[0] + dx * cos - dy * sin, d.center[1] + dx * sin + dy * cos] as [
            number,
            number,
          ]
        }) as Corners,
      )
    }

    const onUp = () => {
      if (!dragRef.current) return
      dragRef.current = null
      map.dragPan.enable()
    }

    map.on('mousedown', onDown)
    map.on('mousemove', onMove)
    map.on('mouseup', onUp)
    map.on('mouseleave', onUp)

    return () => {
      map.off('mousedown', onDown)
      map.off('mousemove', onMove)
      map.off('mouseup', onUp)
      map.off('mouseleave', onUp)
      map.dragPan.enable()
    }
  }, [map, file, adjusting])

  return null
}
