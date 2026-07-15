/** Geometry helpers for studio Curve / Walk curve */

export type CurveNode = {
  coord: [number, number]
  handleIn: [number, number] | null
  handleOut: [number, number] | null
}

export function cubicPoint(
  p0: number[],
  p1: number[],
  p2: number[],
  p3: number[],
  t: number,
): [number, number] {
  const u = 1 - t
  const tt = t * t
  const uu = u * u
  return [
    uu * u * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + tt * t * p3[0],
    uu * u * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + tt * t * p3[1],
  ]
}

export function mirror(anchor: number[], handle: number[]): [number, number] {
  return [2 * anchor[0] - handle[0], 2 * anchor[1] - handle[1]]
}

export function tessellateNodes(nodes: CurveNode[], steps = 12): [number, number][] {
  if (!nodes.length) return []
  if (nodes.length === 1) return [nodes[0].coord.slice() as [number, number]]
  const out: [number, number][] = []
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i]
    const b = nodes[i + 1]
    const c1 = a.handleOut || a.coord
    const c2 = b.handleIn || b.coord
    const curved = a.handleOut || b.handleIn
    if (!curved) {
      if (i === 0) out.push([...a.coord])
      out.push([...b.coord])
      continue
    }
    for (let s = 0; s <= steps; s++) {
      if (i > 0 && s === 0) continue
      out.push(cubicPoint(a.coord, c1, c2, b.coord, s / steps))
    }
  }
  return out
}

export function haversineM(a: number[], b: number[]): number {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b[1] - a[1])
  const dLng = toRad(b[0] - a[0])
  const lat1 = toRad(a[1])
  const lat2 = toRad(b[1])
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function bearingDeg(a: number[], b: number[]): number {
  const lat1 = (a[1] * Math.PI) / 180
  const lat2 = (b[1] * Math.PI) / 180
  const dLng = ((b[0] - a[0]) * Math.PI) / 180
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

export function formatM(m: number): string {
  if (m < 1) return `${(m * 100).toFixed(0)} cm`
  if (m < 100) return `${m.toFixed(1)} m`
  return `${m.toFixed(0)} m`
}

export function pathLengthM(coords: number[][]): number {
  let sum = 0
  for (let i = 0; i < coords.length - 1; i++) sum += haversineM(coords[i], coords[i + 1])
  return sum
}

export function pathAngleDeg(coords: number[][]): number {
  let sum = 0
  for (let i = 0; i < coords.length - 1; i++) sum += bearingDeg(coords[i], coords[i + 1])
  return sum / (coords.length - 1)
}

/** Smallest angle between two bearings (0–180). */
export function angleBetweenBearings(a: number, b: number): number {
  let d = Math.abs(a - b) % 360
  if (d > 180) d = 360 - d
  return d
}

/** How far a handle bends away from the chord direction (degrees). */
export function handleBendDeg(
  anchor: number[],
  handle: number[] | null,
  toward: number[],
): number {
  if (!handle) return 0
  const chord = bearingDeg(anchor, toward)
  const arm = bearingDeg(anchor, handle)
  return angleBetweenBearings(chord, arm)
}

export type CurveMetrics = {
  html: string
  tip: string
}

export function describeCurveNodes(nodes: CurveNode[]): CurveMetrics {
  if (nodes.length < 2) {
    return { html: 'Add at least 2 anchors.', tip: '' }
  }
  const lastA = nodes[nodes.length - 2]
  const lastB = nodes[nodes.length - 1]
  const curved = !!(lastA.handleOut || lastB.handleIn)
  const chordLen = haversineM(lastA.coord, lastB.coord)
  const arcLen = pathLengthM(tessellateNodes([lastA, lastB], 20))
  const bearing = bearingDeg(lastA.coord, lastB.coord)
  const curveDeg = Math.max(
    handleBendDeg(lastA.coord, lastA.handleOut, lastB.coord),
    handleBendDeg(lastB.coord, lastB.handleIn, lastA.coord),
  )
  let turn: number | null = null
  if (nodes.length >= 3) {
    const prev = nodes[nodes.length - 3]
    turn = angleBetweenBearings(
      bearingDeg(prev.coord, lastA.coord),
      bearingDeg(lastA.coord, lastB.coord),
    )
  }
  const total = pathLengthM(tessellateNodes(nodes, 12))
  const typeLabel = curved ? 'Curved' : 'Straight'
  const html = [
    `<div><strong>Last segment:</strong> ${typeLabel}</div>`,
    `<div>Bearing: <strong>${bearing.toFixed(1)}°</strong> (from north)</div>`,
    `<div>Chord: <strong>${formatM(chordLen)}</strong>${
      curved ? ` · Arc ≈ <strong>${formatM(arcLen)}</strong>` : ''
    }</div>`,
    curved
      ? `<div>Curve bend: <strong>${curveDeg.toFixed(1)}°</strong> from chord</div>`
      : `<div class="muted">No handles — segment is straight (0° bend)</div>`,
    turn != null ? `<div>Turn at last vertex: <strong>${turn.toFixed(1)}°</strong></div>` : '',
    `<div>Path total: <strong>${formatM(total)}</strong> · ${nodes.length} anchors</div>`,
  ]
    .filter(Boolean)
    .join('')
  const tip =
    `${typeLabel} · ${bearing.toFixed(0)}° · ` +
    (curved ? `bend ${curveDeg.toFixed(0)}° · ` : '') +
    formatM(curved ? arcLen : chordLen)
  return { html, tip }
}
