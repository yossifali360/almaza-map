function closestOnSegment(
  p: [number, number],
  a: [number, number],
  b: [number, number],
): [number, number] {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-18) return [a[0], a[1]]
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  return [a[0] + t * dx, a[1] + t * dy]
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function cross(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
}

function segmentsProperlyIntersect(
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number],
): boolean {
  const d1 = cross(a[0], a[1], b[0], b[1], c[0], c[1])
  const d2 = cross(a[0], a[1], b[0], b[1], d[0], d[1])
  const d3 = cross(c[0], c[1], d[0], d[1], a[0], a[1])
  const d4 = cross(c[0], c[1], d[0], d[1], b[0], b[1])
  return (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  )
}

function outerRingOf(geometry: GeoJSON.Geometry | null | undefined): number[][] | null {
  if (!geometry) return null
  if (geometry.type === 'Polygon') return geometry.coordinates[0] || null
  if (geometry.type === 'MultiPolygon') return geometry.coordinates[0]?.[0] || null
  return null
}

/** True if two polygon rings overlap in area (shared edges alone are OK). */
export function ringsOverlap(a: number[][], b: number[][]): boolean {
  if (!a?.length || !b?.length) return false
  // Any interior vertex of one inside the other
  for (let i = 0; i < a.length - 1; i++) {
    if (pointInRing(a[i][0], a[i][1], b)) return true
  }
  for (let i = 0; i < b.length - 1; i++) {
    if (pointInRing(b[i][0], b[i][1], a)) return true
  }
  // Crossing edges (proper intersections — not just shared vertices)
  for (let i = 0; i < a.length - 1; i++) {
    const a0 = a[i] as [number, number]
    const a1 = a[i + 1] as [number, number]
    for (let j = 0; j < b.length - 1; j++) {
      const b0 = b[j] as [number, number]
      const b1 = b[j + 1] as [number, number]
      if (segmentsProperlyIntersect(a0, a1, b0, b1)) return true
    }
  }
  return false
}

const AREA_TYPES = new Set([
  'shop',
  'shop-booth',
  'dining',
  'dining-booth',
  'entertainment',
  'anchor-shop',
  'anchor-entertainment',
  'facilities',
  'elevator',
  'escalator',
  'stairs',
  'dead-zone',
])

/**
 * Returns an existing area feature on the same floor that overlaps `geometry`,
 * or null if the placement is clear.
 */
export function findOverlappingAreaFeature(
  geometry: GeoJSON.Geometry,
  existing: GeoJSON.Feature[],
  opts: { level: number; excludeId?: string | null } = { level: 0 },
): GeoJSON.Feature | null {
  const ring = outerRingOf(geometry)
  if (!ring) return null
  const level = Number(opts.level)
  for (const f of existing) {
    const id = featureIdOf(f)
    if (opts.excludeId && id === opts.excludeId) continue
    const t = String(f.properties?.type || '')
    if (!AREA_TYPES.has(t)) continue
    if (Math.abs(Number(f.properties?.level ?? 0) - level) > 0.01) continue
    const other = outerRingOf(f.geometry)
    if (!other) continue
    if (ringsOverlap(ring, other)) return f
  }
  return null
}

/** Snap a click to the nearest point on a polygon outer ring (unit edge / door). */
export function snapToRing(
  lng: number,
  lat: number,
  ring: [number, number][],
): [number, number] | null {
  if (!ring.length) return null
  const p: [number, number] = [lng, lat]
  let best: [number, number] | null = null
  let bestD = Infinity
  for (let i = 0; i < ring.length - 1; i++) {
    const c = closestOnSegment(p, ring[i], ring[i + 1])
    const d = Math.hypot(c[0] - p[0], c[1] - p[1])
    if (d < bestD) {
      bestD = d
      best = c
    }
  }
  return best
}

/** Unit types that can own entrance gates for routing. */
const NON_GATE_HOST = new Set([
  'path-network',
  'routing',
  'floor',
  'gate',
  'poi',
  'landmark',
  'walkable', // legacy — not a gate host
  'dead-zone',
])

export function isGateHostFeature(f: GeoJSON.Feature | null | undefined): boolean {
  if (!f?.geometry) return false
  const t = String(f.properties?.type || '')
  if (NON_GATE_HOST.has(t)) return false
  return f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'
}

export function featureIdOf(f: GeoJSON.Feature | null | undefined): string {
  if (!f) return ''
  return String(f.id ?? f.properties?.id ?? '')
}
