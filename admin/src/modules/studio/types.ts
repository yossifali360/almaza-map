export type Tool = 'select' | 'point' | 'polygon' | 'curve' | 'line' | 'walk-curve' | 'gate'

export type StudioMeta = {
  level: number
  floorId: string
  storeId: string
  facilityId: string
  title: string
  type: string
}

export type PersistGeometryOpts = {
  clearOverlay?: boolean
  clearTitle?: boolean
  reload?: boolean
  select?: boolean
  type?: string
  stayOnTool?: boolean
  properties_extra?: Record<string, unknown>
  store_id?: string | null
  facility_id?: string | null
  title?: string | null
}

export type LoadExistingTarget = number | { level?: number; floorId?: string }

export type LoadExistingOpts = { history?: 'reset' | 'push' | 'none' }

export function isLevelChangerType(t: string): boolean {
  return t === 'elevator' || t === 'stairs' || t === 'escalator'
}

export function isCorridorFeature(f: GeoJSON.Feature | null | undefined): boolean {
  if (!f) return false
  const p = f.properties || {}
  return (
    p.class === 'path' ||
    p.type === 'path-network' ||
    p.type === 'routing' ||
    f.geometry?.type === 'LineString' ||
    f.geometry?.type === 'MultiLineString'
  )
}

export const STUDIO_TOOLS: { id: Tool; label: string }[] = [
  { id: 'select', label: 'Select' },
  { id: 'gate', label: 'Gate' },
  { id: 'point', label: 'Point' },
  { id: 'polygon', label: 'Polygon' },
  { id: 'curve', label: 'Curve' },
  { id: 'line', label: 'Walk corridor' },
  { id: 'walk-curve', label: 'Walk curve' },
]

export function isBezierTool(t: Tool): boolean {
  return t === 'curve' || t === 'walk-curve'
}

/** Pixel distance to first vertex to close a polygon. */
export const CLOSE_PX = 14

export const HIT_LAYERS = [
  'existing-point-hit',
  'existing-point',
  'existing-line-hit',
  'existing-changer-base',
  'existing-elevator',
  'existing-fill',
] as const
