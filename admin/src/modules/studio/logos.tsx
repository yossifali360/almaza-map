import maplibregl, { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'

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
    logoUrlBySource.delete(sid)
  } catch {
    /* ignore */
  }
}

export function resolveLogoUrl(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null
  const url = raw.trim()
  if (/^(blob:|data:)/i.test(url)) return url
  if (/^https?:\/\//i.test(url)) {
    try {
      const u = new URL(url)
      if (u.pathname.startsWith('/storage/')) return u.pathname
    } catch {
      /* keep absolute */
    }
    return url
  }
  return url.startsWith('/') ? url : `/${url}`
}

const logoUrlBySource = new Map<string, string>()

function loadImageUrl(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(true)
    img.onerror = () => resolve(false)
    img.src = url
  })
}

function upsertLogoImage(map: MapLibreMap, featureId: string, url: string, corners: LogoCorners) {
  if (!styleReady(map)) return
  const resolved = resolveLogoUrl(url)
  if (!resolved) return
  const sid = sourceId(featureId)
  const lid = layerId(featureId)
  try {
    const existing = map.getSource(sid) as maplibregl.ImageSource | undefined
    if (existing && logoUrlBySource.get(sid) === resolved) {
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
    // URL changed or first paint — recreate so MapLibre reloads the image
    removeLogoImage(map, featureId)
    map.addSource(sid, { type: 'image', url: resolved, coordinates: corners })
    logoUrlBySource.set(sid, resolved)
    map.addLayer({
      id: lid,
      type: 'raster',
      source: sid,
      paint: { 'raster-opacity': 1, 'raster-fade-duration': 0 },
    })
    try {
      map.moveLayer(lid)
    } catch {
      /* ignore */
    }
  } catch (err) {
    console.warn('[studio logos] upsert failed', featureId, err)
  }
}

export type LogoStoreLookup = Record<string, string | null | undefined>

/**
 * Clear MapLibre logo rasters — admin paints logos via StudioLogosOverlay
 * (HTML on the map container) so they stay visible above fills and update
 * every render frame like MapLibre markers (locked on zoom/pan).
 */
export async function syncFeatureLogos(
  map: MapLibreMap,
  _features: GeoJSON.Feature[] = [],
  draft?: LogoDraft | null,
  _logoByStoreId?: LogoStoreLookup | null,
) {
  if (!styleReady(map)) return
  try {
    const style = map.getStyle()
    for (const layer of [...(style?.layers || [])]) {
      if (!layer.id.startsWith('logo-img-layer-')) continue
      const fid = layer.id.slice('logo-img-layer-'.length)
      removeLogoImage(map, fid)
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

/** Keep logo rasters above studio fill + TerraDraw — idle only. */
export function installLogoStackKeeper(map: MapLibreMap): () => void {
  const kick = () => raiseLogoLayers(map)
  map.on('idle', kick)
  kick()
  return () => {
    map.off('idle', kick)
  }
}

export function refreshLogoGizmo(map: MapLibreMap, draft?: LogoDraft | null) {
  setGizmo(map, draft ? clampCornersToRing(draft.corners, draft.ring) : null)
  raiseLogoLayers(map)
}

export function ensureLogoLayers(map: MapLibreMap) {
  ensureGizmo(map)
}

export type ScreenPt = { x: number; y: number }

/** Local size of the transformed img (homography source square). */
export const LOGO_SRC_SIZE = 100

function adj(m: number[]): number[] {
  return [
    m[4] * m[8] - m[5] * m[7],
    m[2] * m[7] - m[1] * m[8],
    m[1] * m[5] - m[2] * m[4],
    m[5] * m[6] - m[3] * m[8],
    m[0] * m[8] - m[2] * m[6],
    m[2] * m[3] - m[0] * m[5],
    m[3] * m[7] - m[4] * m[6],
    m[1] * m[6] - m[0] * m[7],
    m[0] * m[4] - m[1] * m[3],
  ]
}

function multmm(a: number[], b: number[]): number[] {
  const c = new Array(9)
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let cij = 0
      for (let k = 0; k < 3; k++) cij += a[3 * i + k] * b[3 * k + j]
      c[3 * i + j] = cij
    }
  }
  return c
}

function multmv(m: number[], v: number[]): number[] {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ]
}

function basisToPoints(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, x4: number, y4: number) {
  const m = [x1, x2, x3, y1, y2, y3, 1, 1, 1]
  const v = multmv(adj(m), [x4, y4, 1])
  return multmm(m, [v[0], 0, 0, 0, v[1], 0, 0, 0, v[2]])
}

function general2DProjection(
  x1s: number,
  y1s: number,
  x1d: number,
  y1d: number,
  x2s: number,
  y2s: number,
  x2d: number,
  y2d: number,
  x3s: number,
  y3s: number,
  x3d: number,
  y3d: number,
  x4s: number,
  y4s: number,
  x4d: number,
  y4d: number,
) {
  const s = basisToPoints(x1s, y1s, x2s, y2s, x3s, y3s, x4s, y4s)
  const d = basisToPoints(x1d, y1d, x2d, y2d, x3d, y3d, x4d, y4d)
  return multmm(d, adj(s))
}

/** Map LOGO_SRC_SIZE² square → projected TL,TR,BR,BL (works under pitch). */
export function quadToMatrix3d(tl: ScreenPt, tr: ScreenPt, br: ScreenPt, bl: ScreenPt): string {
  const t = general2DProjection(
    0,
    0,
    tl.x,
    tl.y,
    LOGO_SRC_SIZE,
    0,
    tr.x,
    tr.y,
    LOGO_SRC_SIZE,
    LOGO_SRC_SIZE,
    br.x,
    br.y,
    0,
    LOGO_SRC_SIZE,
    bl.x,
    bl.y,
  )
  for (let i = 0; i < 9; i++) t[i] /= t[8]
  return `matrix3d(${t[0]},${t[3]},0,${t[6]},${t[1]},${t[4]},0,${t[7]},0,0,1,0,${t[2]},${t[5]},0,${t[8]})`
}

type Props = {
  map: MapLibreMap | null
  draft: LogoDraft | null
  onChange: (corners: LogoCorners) => void
}

type ScreenPtLocal = ScreenPt

function projectCorners(map: MapLibreMap, corners: LogoCorners): ScreenPtLocal[] {
  return corners.map((c) => {
    const p = map.project({ lng: c[0], lat: c[1] })
    return { x: p.x, y: p.y }
  })
}

function projectRotate(map: MapLibreMap, corners: LogoCorners): ScreenPt {
  const r = rotateHandle(corners)
  const p = map.project({ lng: r[0], lat: r[1] })
  return { x: p.x, y: p.y }
}

/**
 * HTML edit handles + draft logo, portaled into MapLibre's canvas container
 * so they stay locked during CSS zoom transforms and sit above WebGL.
 */
export function LogoEditControls({ map, draft, onChange }: Props) {
  const draftRef = useRef<LogoDraft | null>(draft)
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
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [screen, setScreen] = useState<{
    corners: ScreenPt[]
    rotate: ScreenPt
    midTop: ScreenPt
  } | null>(null)

  useEffect(() => {
    if (!map) {
      setHost(null)
      return
    }
    const parent = map.getContainer()
    const el = document.createElement('div')
    el.className = 'studio-logo-edit-controls'
    el.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:6;overflow:hidden;'
    parent.appendChild(el)
    setHost(el)
    return () => {
      el.remove()
      setHost(null)
    }
  }, [map])

  useEffect(() => {
    if (draggingRef.current) return
    draftRef.current = draft
  }, [draft])

  const paintScreen = (corners: LogoCorners) => {
    if (!map || !draftRef.current) return
    const next = clampCornersToRing(corners, draftRef.current.ring)
    draftRef.current = { ...draftRef.current, corners: next }
    const pts = projectCorners(map, next)
    const rot = projectRotate(map, next)
    setScreen({
      corners: pts,
      rotate: rot,
      midTop: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
    })
    return next
  }

  useEffect(() => {
    if (!map || !draft) {
      setScreen(null)
      return
    }
    if (!draggingRef.current) draftRef.current = draft

    const refresh = () => {
      if (draggingRef.current) return
      const d = draftRef.current
      if (!d) return
      paintScreen(d.corners)
    }
    refresh()
    map.on('move', refresh)
    map.on('zoom', refresh)
    map.on('rotate', refresh)
    map.on('pitch', refresh)
    map.on('resize', refresh)
    return () => {
      map.off('move', refresh)
      map.off('zoom', refresh)
      map.off('rotate', refresh)
      map.off('pitch', refresh)
      map.off('resize', refresh)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, draft])

  function startDrag(
    e: ReactPointerEvent,
    mode: 'move' | 'resize' | 'rotate',
    cornerIndex = 0,
  ) {
    if (!map || !draftRef.current || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const d = draftRef.current
    const c = d.corners
    const center = centerOf(c)
    const rect = map.getCanvas().getBoundingClientRect()
    const pt = map.unproject([e.clientX - rect.left, e.clientY - rect.top])
    const start: [number, number] = [pt.lng, pt.lat]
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
      startDist: Math.hypot(c[cornerIndex][0] - center[0], c[cornerIndex][1] - center[1]),
    }

    const onMove = (ev: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || !map) return
      const r = map.getCanvas().getBoundingClientRect()
      const p = map.unproject([ev.clientX - r.left, ev.clientY - r.top])
      const cur: [number, number] = [p.lng, p.lat]
      if (drag.mode === 'move') {
        paintScreen(
          drag.corners.map(
            (q) =>
              [q[0] + (cur[0] - drag.start[0]), q[1] + (cur[1] - drag.start[1])] as [
                number,
                number,
              ],
          ) as LogoCorners,
        )
        return
      }
      if (drag.mode === 'resize') {
        const dist = Math.hypot(cur[0] - drag.center[0], cur[1] - drag.center[1])
        const scale = Math.max(0.05, Math.min(20, drag.startDist > 0 ? dist / drag.startDist : 1))
        paintScreen(
          drag.corners.map(
            (q) =>
              [
                drag.center[0] + (q[0] - drag.center[0]) * scale,
                drag.center[1] + (q[1] - drag.center[1]) * scale,
              ] as [number, number],
          ) as LogoCorners,
        )
        return
      }
      const ang = Math.atan2(cur[0] - drag.center[0], cur[1] - drag.center[1])
      const delta = ang - drag.startAngle
      const cos = Math.cos(delta)
      const sin = Math.sin(delta)
      paintScreen(
        drag.corners.map((q) => {
          const dx = q[0] - drag.center[0]
          const dy = q[1] - drag.center[1]
          return [
            drag.center[0] + dx * cos - dy * sin,
            drag.center[1] + dx * sin + dy * cos,
          ] as [number, number]
        }) as LogoCorners,
      )
    }

    const onUp = () => {
      const corners = draftRef.current?.corners
      dragRef.current = null
      draggingRef.current = false
      if (corners) {
        const committed: LogoCorners = [
          [...corners[0]] as [number, number],
          [...corners[1]] as [number, number],
          [...corners[2]] as [number, number],
          [...corners[3]] as [number, number],
        ]
        if (draftRef.current) draftRef.current = { ...draftRef.current, corners: committed }
        onChangeRef.current(committed)
      }
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  if (!host || !draft || !screen) return null

  const framePoints = [...screen.corners, screen.corners[0]]
    .map((p) => `${p.x},${p.y}`)
    .join(' ')
  const logoMatrix = quadToMatrix3d(
    screen.corners[0],
    screen.corners[1],
    screen.corners[2],
    screen.corners[3],
  )
  const draftLogoUrl = resolveLogoUrl(draft.logoUrl)

  return createPortal(
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {draftLogoUrl ? (
        <img
          src={draftLogoUrl}
          alt=""
          draggable={false}
          className="absolute left-0 top-0 object-fill"
          style={{
            width: LOGO_SRC_SIZE,
            height: LOGO_SRC_SIZE,
            transformOrigin: '0 0',
            transform: logoMatrix,
            willChange: 'transform',
          }}
        />
      ) : null}
      <svg className="absolute inset-0 h-full w-full overflow-visible">
        <polygon
          points={framePoints}
          fill="rgba(251,176,59,0.08)"
          stroke="#fbb03b"
          strokeWidth={2}
          strokeDasharray="6 4"
          className="pointer-events-auto cursor-move"
          onPointerDown={(e) => startDrag(e, 'move')}
        />
        <line
          x1={screen.midTop.x}
          y1={screen.midTop.y}
          x2={screen.rotate.x}
          y2={screen.rotate.y}
          stroke="#fbb03b"
          strokeWidth={1.5}
        />
      </svg>
      {screen.corners.map((p, i) => (
        <button
          key={i}
          type="button"
          aria-label={`Resize corner ${i + 1}`}
          className="pointer-events-auto absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#fbb03b] bg-white shadow cursor-nwse-resize"
          style={{ left: p.x, top: p.y }}
          onPointerDown={(e) => startDrag(e, 'resize', i)}
        />
      ))}
      <button
        type="button"
        aria-label="Rotate logo"
        className="pointer-events-auto absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#fbb03b] shadow cursor-grab"
        style={{ left: screen.rotate.x, top: screen.rotate.y }}
        onPointerDown={(e) => startDrag(e, 'rotate')}
      />
    </div>,
    host,
  )
}


/** Fit logo to ~32% of the unit bbox (same idea as Trace “Fit to view”). */
export function fitLogoToUnit(ring: [number, number][] | undefined | null): LogoCorners | null {
  if (!ring || ring.length < 3) return null
  const b = ringBbox(ring)
  const cx = (b.minLng + b.maxLng) / 2
  const cy = (b.minLat + b.maxLat) / 2
  return cornersFromLegacy(cx, cy, 0.55, ring)
}

export type { LogoCorners as Corners }
