import maplibregl, { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'

/** TL, TR, BR, BL in lng/lat — same model as Trace overlay (georeferenced). */
export type LogoCorners = [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
]

export type LogoPlacement = {
  corners: LogoCorners
}

export type LogoDraft = {
  featureId: string
  corners: LogoCorners
  logoUrl: string
  ring?: [number, number][]
}

function emptyFc(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] }
}

function sourceId(featureId: string) {
  return `logo-img-${featureId}`
}
function layerId(featureId: string) {
  return `logo-img-layer-${featureId}`
}
const GIZMO = 'logo-edit-gizmo'
const GIZMO_LAYERS = [
  'logo-edit-fill',
  'logo-edit-outline',
  'logo-edit-rotate-arm',
  'logo-edit-corners',
  'logo-edit-rotate',
] as const

export function centerOf(c: LogoCorners): [number, number] {
  return [
    (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4,
    (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4,
  ]
}

function rotateHandle(c: LogoCorners): [number, number] {
  const mid: [number, number] = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2]
  const center = centerOf(c)
  return [center[0] + (mid[0] - center[0]) * 1.25, center[1] + (mid[1] - center[1]) * 1.25]
}

export function featureRing(f: GeoJSON.Feature): [number, number][] | null {
  const g = f.geometry
  if (!g) return null
  if (g.type === 'Polygon' && g.coordinates[0]?.length >= 4) {
    return g.coordinates[0].map((c) => [c[0], c[1]] as [number, number])
  }
  if (g.type === 'MultiPolygon' && g.coordinates[0]?.[0]?.length >= 4) {
    return g.coordinates[0][0].map((c) => [c[0], c[1]] as [number, number])
  }
  return null
}

export function featureCentroid(f: GeoJSON.Feature): [number, number] | null {
  const ring = featureRing(f)
  if (ring && ring.length >= 3) {
    let sx = 0
    let sy = 0
    const closed =
      ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
    const n = Math.max(1, ring.length - (closed ? 1 : 0))
    for (let i = 0; i < n; i++) {
      sx += ring[i][0]
      sy += ring[i][1]
    }
    return [sx / n, sy / n]
  }
  if (f.geometry?.type === 'Point') {
    return [f.geometry.coordinates[0], f.geometry.coordinates[1]]
  }
  const x = Number(f.properties?.x)
  const y = Number(f.properties?.y)
  if (Number.isFinite(x) && Number.isFinite(y)) return [x, y]
  return null
}

export function pointInRing(lng: number, lat: number, ring: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function closestOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): [number, number] {
  const abx = bx - ax
  const aby = by - ay
  const t = Math.max(
    0,
    Math.min(1, ((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby + 1e-15)),
  )
  return [ax + t * abx, ay + t * aby]
}

export function clampToRing(lng: number, lat: number, ring: [number, number][]): [number, number] {
  if (ring.length < 3) return [lng, lat]
  if (pointInRing(lng, lat, ring)) return [lng, lat]
  let best: [number, number] = [ring[0][0], ring[0][1]]
  let bestD = Infinity
  for (let i = 0; i < ring.length - 1; i++) {
    const c = closestOnSegment(lng, lat, ring[i][0], ring[i][1], ring[i + 1][0], ring[i + 1][1])
    const d = (lng - c[0]) ** 2 + (lat - c[1]) ** 2
    if (d < bestD) {
      bestD = d
      best = c
    }
  }
  return best
}

/** Translate corners so their center stays inside the unit. */
export function clampCornersToRing(corners: LogoCorners, ring?: [number, number][]): LogoCorners {
  if (!ring?.length) return corners
  const c = centerOf(corners)
  const [lng, lat] = clampToRing(c[0], c[1], ring)
  const dLng = lng - c[0]
  const dLat = lat - c[1]
  if (dLng === 0 && dLat === 0) return corners
  return corners.map((p) => [p[0] + dLng, p[1] + dLat] as [number, number]) as LogoCorners
}

function ringBbox(ring: [number, number][]) {
  let minLng = Infinity
  let maxLng = -Infinity
  let minLat = Infinity
  let maxLat = -Infinity
  for (const [lng, lat] of ring) {
    minLng = Math.min(minLng, lng)
    maxLng = Math.max(maxLng, lng)
    minLat = Math.min(minLat, lat)
    maxLat = Math.max(maxLat, lat)
  }
  return { minLng, maxLng, minLat, maxLat }
}

/** Build geographic corners from legacy center+size or from unit footprint. */
export function cornersFromLegacy(
  lng: number,
  lat: number,
  size = 0.55,
  ring?: [number, number][] | null,
): LogoCorners {
  let halfW: number
  let halfH: number
  if (ring && ring.length >= 3) {
    const b = ringBbox(ring)
    const scale = Math.max(0.15, Math.min(1.2, size / 0.55)) * 0.32
    halfW = Math.max((b.maxLng - b.minLng) * scale, 1e-7)
    halfH = Math.max((b.maxLat - b.minLat) * scale, 1e-7)
  } else {
    // ~geographic extent (degrees) — fixed on the map, not screen pixels
    const meters = 4 * Math.max(0.2, size)
    halfW = meters / (111320 * Math.cos((lat * Math.PI) / 180)) / 2
    halfH = meters / 110540 / 2
  }
  return [
    [lng - halfW, lat + halfH],
    [lng + halfW, lat + halfH],
    [lng + halfW, lat - halfH],
    [lng - halfW, lat - halfH],
  ]
}

export function parseLogoCorners(props: Record<string, unknown> | null | undefined, f: GeoJSON.Feature): LogoCorners | null {
  const meta = props?.metadata as { logo?: { corners?: unknown; lng?: number; lat?: number; size?: number } } | undefined
  const logo = meta?.logo
  if (Array.isArray(logo?.corners) && logo!.corners!.length === 4) {
    const c = logo!.corners as number[][]
    return [
      [Number(c[0][0]), Number(c[0][1])],
      [Number(c[1][0]), Number(c[1][1])],
      [Number(c[2][0]), Number(c[2][1])],
      [Number(c[3][0]), Number(c[3][1])],
    ]
  }
  // Flat props from API
  const flat = props?.logo_corners
  if (Array.isArray(flat) && flat.length === 4) {
    const c = flat as number[][]
    return [
      [Number(c[0][0]), Number(c[0][1])],
      [Number(c[1][0]), Number(c[1][1])],
      [Number(c[2][0]), Number(c[2][1])],
      [Number(c[3][0]), Number(c[3][1])],
    ]
  }
  const center = featureCentroid(f)
  const lng = Number(props?.logo_lng ?? props?.x ?? center?.[0])
  const lat = Number(props?.logo_lat ?? props?.y ?? center?.[1])
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null
  const size = Number(props?.logo_size ?? 0.55)
  return cornersFromLegacy(lng, lat, size, featureRing(f))
}

function styleReady(map: MapLibreMap): boolean {
  try {
    return Boolean(map.getStyle() && map.isStyleLoaded())
  } catch {
    return false
  }
}

function ensureGizmo(map: MapLibreMap) {
  if (!styleReady(map)) return
  try {
    if (map.getSource(GIZMO)) return
    map.addSource(GIZMO, { type: 'geojson', data: emptyFc() })
    map.addLayer({
      id: 'logo-edit-fill',
      type: 'fill',
      source: GIZMO,
      filter: ['==', ['get', 'kind'], 'frame'],
      paint: { 'fill-color': '#fbb03b', 'fill-opacity': 0.08 },
    })
    map.addLayer({
      id: 'logo-edit-outline',
      type: 'line',
      source: GIZMO,
      filter: ['==', ['get', 'kind'], 'frame'],
      paint: { 'line-color': '#fbb03b', 'line-width': 2, 'line-dasharray': [2, 1] },
    })
    map.addLayer({
      id: 'logo-edit-rotate-arm',
      type: 'line',
      source: GIZMO,
      filter: ['==', ['get', 'kind'], 'rotate-arm'],
      paint: { 'line-color': '#fbb03b', 'line-width': 1.5 },
    })
    map.addLayer({
      id: 'logo-edit-corners',
      type: 'circle',
      source: GIZMO,
      filter: ['==', ['get', 'kind'], 'corner'],
      paint: {
        'circle-radius': 6,
        'circle-color': '#fff',
        'circle-stroke-color': '#fbb03b',
        'circle-stroke-width': 2,
      },
    })
    map.addLayer({
      id: 'logo-edit-rotate',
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
  } catch {
    /* style may still be settling */
  }
}

function setGizmo(map: MapLibreMap, corners: LogoCorners | null) {
  if (!styleReady(map)) return
  ensureGizmo(map)
  const src = map.getSource(GIZMO) as maplibregl.GeoJSONSource | undefined
  if (!src) return
  if (!corners) {
    src.setData(emptyFc())
    return
  }
  const midTop: [number, number] = [
    (corners[0][0] + corners[1][0]) / 2,
    (corners[0][1] + corners[1][1]) / 2,
  ]
  const rot = rotateHandle(corners)
  src.setData({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { kind: 'frame' },
        geometry: { type: 'Polygon', coordinates: [[...corners, corners[0]]] },
      },
      {
        type: 'Feature',
        properties: { kind: 'rotate-arm' },
        geometry: { type: 'LineString', coordinates: [midTop, rot] },
      },
      { type: 'Feature', properties: { kind: 'rotate' }, geometry: { type: 'Point', coordinates: rot } },
      ...corners.map((pt, i) => ({
        type: 'Feature' as const,
        properties: { kind: 'corner', index: i },
        geometry: { type: 'Point' as const, coordinates: pt },
      })),
    ],
  })
  for (const id of GIZMO_LAYERS) {
    try {
      if (map.getLayer(id)) map.moveLayer(id)
    } catch {
      /* ignore */
    }
  }
}

function removeLogoImage(map: MapLibreMap, featureId: string) {
  if (!styleReady(map)) return
  const lid = layerId(featureId)
  const sid = sourceId(featureId)
  try {
    if (map.getLayer(lid)) map.removeLayer(lid)
    if (map.getSource(sid)) map.removeSource(sid)
  } catch {
    /* ignore */
  }
}

function upsertLogoImage(map: MapLibreMap, featureId: string, url: string, corners: LogoCorners) {
  if (!styleReady(map)) return
  const sid = sourceId(featureId)
  const lid = layerId(featureId)
  try {
    const existing = map.getSource(sid) as maplibregl.ImageSource | undefined
    if (existing) {
      existing.setCoordinates(corners)
      if (!map.getLayer(lid)) {
        map.addLayer({
          id: lid,
          type: 'raster',
          source: sid,
          paint: { 'raster-opacity': 1, 'raster-fade-duration': 0 },
        })
      }
      try {
        map.moveLayer(lid)
      } catch {
        /* ignore */
      }
      return
    }
    map.addSource(sid, { type: 'image', url, coordinates: corners })
    map.addLayer({
      id: lid,
      type: 'raster',
      source: sid,
      paint: { 'raster-opacity': 1, 'raster-fade-duration': 0 },
    })
  } catch {
    /* style not ready / duplicate source race */
  }
}

/**
 * Render all store logos as georeferenced MapLibre image overlays
 * (size stays fixed on the map when zooming — unlike symbol icon-size).
 */
export async function syncFeatureLogos(
  map: MapLibreMap,
  features: GeoJSON.Feature[],
  draft?: LogoDraft | null,
) {
  if (!styleReady(map)) return
  ensureGizmo(map)
  const keep = new Set<string>()

  for (const f of features) {
    const id = String(f.id ?? f.properties?.id ?? '')
    const logoUrl =
      (draft?.featureId === id ? draft.logoUrl : undefined) ||
      (f.properties?.logo_url as string | undefined)
    if (!id || !logoUrl) continue
    keep.add(id)

    let corners =
      draft?.featureId === id
        ? draft.corners
        : parseLogoCorners(f.properties as Record<string, unknown>, f)
    if (!corners) continue
    if (draft?.featureId === id && draft.ring) {
      corners = clampCornersToRing(corners, draft.ring)
    }
    upsertLogoImage(map, id, logoUrl, corners)
  }

  if (draft && !keep.has(draft.featureId) && draft.logoUrl) {
    keep.add(draft.featureId)
    upsertLogoImage(
      map,
      draft.featureId,
      draft.logoUrl,
      clampCornersToRing(draft.corners, draft.ring),
    )
  }

  // Remove stale logo layers
  try {
    const style = map.getStyle()
    for (const layer of style?.layers || []) {
      if (!layer.id.startsWith('logo-img-layer-')) continue
      const fid = layer.id.slice('logo-img-layer-'.length)
      if (!keep.has(fid)) removeLogoImage(map, fid)
    }
  } catch {
    /* ignore */
  }

  setGizmo(map, draft ? clampCornersToRing(draft.corners, draft.ring) : null)
}

export function raiseLogoLayers(map: MapLibreMap) {
  if (!styleReady(map)) return
  try {
    const style = map.getStyle()
    for (const layer of style?.layers || []) {
      if (
        layer.id.startsWith('logo-img-layer-') ||
        GIZMO_LAYERS.includes(layer.id as (typeof GIZMO_LAYERS)[number])
      ) {
        try {
          map.moveLayer(layer.id)
        } catch {
          /* ignore */
        }
      }
    }
  } catch {
    /* ignore */
  }
}

export function refreshLogoGizmo(map: MapLibreMap, draft?: LogoDraft | null) {
  setGizmo(map, draft ? clampCornersToRing(draft.corners, draft.ring) : null)
  raiseLogoLayers(map)
}

type Props = {
  map: MapLibreMap | null
  draft: LogoDraft | null
  onChange: (corners: LogoCorners) => void
}

/**
 * Trace-overlay-style controls: drag body to move, corner to resize, top handle to rotate.
 * Corners are geographic — zoom does not change logo map size.
 *
 * Live geometry stays in refs during drag (like TraceOverlay) so React state
 * updates do not tear down listeners mid-gesture.
 */
export function LogoEditControls({ map, draft, onChange }: Props) {
  const draftRef = useRef(draft)
  draftRef.current = draft
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const draggingRef = useRef(false)
  const dragRef = useRef<{
    mode: 'move' | 'resize' | 'rotate'
    start: [number, number]
    corners: LogoCorners
    center: [number, number]
    startAngle: number
    startDist: number
  } | null>(null)

  // Paint / gizmo from props — skip while dragging so parent re-renders can't interrupt
  useEffect(() => {
    if (!map) return

    const paint = () => {
      if (!styleReady(map)) return
      if (!draft) {
        setGizmo(map, null)
        return
      }
      if (draggingRef.current) return
      const corners = clampCornersToRing(draft.corners, draft.ring)
      upsertLogoImage(map, draft.featureId, draft.logoUrl, corners)
      setGizmo(map, corners)
      raiseLogoLayers(map)
    }

    if (styleReady(map)) {
      paint()
      return
    }
    map.once('load', paint)
    map.once('idle', paint)
    return () => {
      map.off('load', paint)
      map.off('idle', paint)
    }
  }, [map, draft])

  useEffect(() => {
    if (!map || !draft) return
    const featureId = draft.featureId

    const paint = (corners: LogoCorners) => {
      const next = clampCornersToRing(corners, draftRef.current?.ring)
      if (draftRef.current) draftRef.current = { ...draftRef.current, corners: next }
      const sid = sourceId(featureId)
      const img = map.getSource(sid) as maplibregl.ImageSource | undefined
      img?.setCoordinates(next)
      setGizmo(map, next)
      return next
    }

    const onDown = (e: maplibregl.MapMouseEvent) => {
      if (e.originalEvent.button !== 0) return
      const d = draftRef.current
      if (!d) return
      const layers = GIZMO_LAYERS.filter((id) => map.getLayer(id))
      if (!layers.length) return
      const hits = map.queryRenderedFeatures(e.point, { layers: [...layers] })
      if (!hits.length) return
      const kind = String(hits[0].properties?.kind ?? '')
      const c = d.corners
      const center = centerOf(c)
      const start: [number, number] = [e.lngLat.lng, e.lngLat.lat]
      const mode: 'move' | 'resize' | 'rotate' =
        kind === 'rotate' || kind === 'rotate-arm'
          ? 'rotate'
          : kind === 'corner'
            ? 'resize'
            : 'move'
      const ci = Number(hits[0].properties?.index ?? 0)
      draggingRef.current = true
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
      const drag = dragRef.current
      if (!drag) return
      const cur: [number, number] = [e.lngLat.lng, e.lngLat.lat]
      if (drag.mode === 'move') {
        const dLng = cur[0] - drag.start[0]
        const dLat = cur[1] - drag.start[1]
        paint(
          drag.corners.map((p) => [p[0] + dLng, p[1] + dLat] as [number, number]) as LogoCorners,
        )
        return
      }
      if (drag.mode === 'resize') {
        const dist = Math.hypot(cur[0] - drag.center[0], cur[1] - drag.center[1])
        const scale = Math.max(0.05, Math.min(20, drag.startDist > 0 ? dist / drag.startDist : 1))
        paint(
          drag.corners.map(
            (p) =>
              [
                drag.center[0] + (p[0] - drag.center[0]) * scale,
                drag.center[1] + (p[1] - drag.center[1]) * scale,
              ] as [number, number],
          ) as LogoCorners,
        )
        return
      }
      const ang = Math.atan2(cur[0] - drag.center[0], cur[1] - drag.center[1])
      const delta = ang - drag.startAngle
      const cos = Math.cos(delta)
      const sin = Math.sin(delta)
      paint(
        drag.corners.map((p) => {
          const dx = p[0] - drag.center[0]
          const dy = p[1] - drag.center[1]
          return [
            drag.center[0] + dx * cos - dy * sin,
            drag.center[1] + dx * sin + dy * cos,
          ] as [number, number]
        }) as LogoCorners,
      )
    }

    const onUp = () => {
      if (!dragRef.current) return
      dragRef.current = null
      draggingRef.current = false
      const corners = draftRef.current?.corners
      if (corners) onChangeRef.current(corners)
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
      // Do not clear drag / gizmo here — only featureId changes remount this effect
      draggingRef.current = false
      dragRef.current = null
    }
  }, [map, draft?.featureId])

  return null
}

/** Fit logo to ~32% of the unit bbox (same idea as Trace “Fit to view”). */
export function fitLogoToUnit(ring: [number, number][] | undefined | null): LogoCorners | null {
  if (!ring || ring.length < 3) return null
  const b = ringBbox(ring)
  const cx = (b.minLng + b.maxLng) / 2
  const cy = (b.minLat + b.maxLat) / 2
  return cornersFromLegacy(cx, cy, 0.55, ring)
}

// Back-compat no-ops / aliases used by older call sites
export function ensureLogoLayers(map: MapLibreMap) {
  ensureGizmo(map)
}

export type { LogoCorners as Corners }
