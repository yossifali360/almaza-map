/**
 * Build grey stepped extrusions for escalator / stairs footprints
 * (visitor + studio preview). Elevators stay solid boxes elsewhere.
 */

const STEP_COUNT = 10
/** Rise per step in meters — total ~2.2 m wedge. */
const STEP_RISE_M = 0.22

function outerRing(f: GeoJSON.Feature): number[][] | null {
  const g = f.geometry;
  if (!g) return null;
  if (g.type === "Polygon") return g.coordinates[0] ?? null;
  if (g.type === "MultiPolygon") return g.coordinates[0]?.[0] ?? null;
  return null;
}

function isSteppedType(type: string): boolean {
  return type === "escalator" || type === "stairs";
}

/** Principal axis from point cloud (longest variance). */
function principalAxis(pts: number[][]): {
  cx: number;
  cy: number;
  ux: number;
  uy: number;
  vx: number;
  vy: number;
} {
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p[0];
    cy += p[1];
  }
  const n = Math.max(1, pts.length);
  cx /= n;
  cy /= n;

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of pts) {
    const dx = p[0] - cx;
    const dy = p[1] - cy;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }

  // Eigenvector for largest eigenvalue of [[sxx,sxy],[sxy,syy]]
  const trace = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const gap = Math.sqrt(Math.max(0, (trace * trace) / 4 - det));
  const l1 = trace / 2 + gap;
  let ux = sxy;
  let uy = l1 - sxx;
  if (Math.abs(ux) + Math.abs(uy) < 1e-18) {
    ux = 1;
    uy = 0;
  }
  const ulen = Math.hypot(ux, uy) || 1;
  ux /= ulen;
  uy /= ulen;
  // Perpendicular
  const vx = -uy;
  const vy = ux;
  return { cx, cy, ux, uy, vx, vy };
}

/**
 * Expand escalator/stairs polygons into rising step strips along the long axis.
 */
export function buildLevelChangerSteps(
  features: GeoJSON.Feature[],
  levelFilter?: number
): GeoJSON.FeatureCollection {
  const out: GeoJSON.Feature[] = [];

  for (const f of features) {
    const type = String(f.properties?.type || "");
    if (!isSteppedType(type)) continue;
    const level = Number(f.properties?.level ?? 0);
    if (
      levelFilter != null &&
      Number.isFinite(levelFilter) &&
      Math.abs(level - levelFilter) > 0.01
    ) {
      continue;
    }
    const ring = outerRing(f);
    if (!ring || ring.length < 4) continue;

    const pts = ring.slice(0, -1).map((c) => [c[0], c[1]] as [number, number]);
    if (pts.length < 3) continue;

    const { cx, cy, ux, uy, vx, vy } = principalAxis(pts);
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const p of pts) {
      const du = (p[0] - cx) * ux + (p[1] - cy) * uy;
      const dv = (p[0] - cx) * vx + (p[1] - cy) * vy;
      minU = Math.min(minU, du);
      maxU = Math.max(maxU, du);
      minV = Math.min(minV, dv);
      maxV = Math.max(maxV, dv);
    }
    const spanU = maxU - minU;
    if (spanU < 1e-12) continue;

    // Slight inset on cross-axis so steps sit inside the drawn footprint
    const padV = (maxV - minV) * 0.04;
    const v0 = minV + padV;
    const v1 = maxV - padV;

    const hostId = String(f.id ?? f.properties?.id ?? "");
    const color = String(f.properties?.color || "#64748B");

    for (let i = 0; i < STEP_COUNT; i++) {
      const t0 = i / STEP_COUNT;
      const t1 = (i + 1) / STEP_COUNT;
      const u0 = minU + spanU * t0;
      const u1 = minU + spanU * t1;
      // Tiny overlap so gaps don't show between steps
      const uA = u0 - spanU * 0.002;
      const uB = u1 + spanU * 0.002;

      const corners: [number, number][] = [
        [cx + ux * uA + vx * v0, cy + uy * uA + vy * v0],
        [cx + ux * uB + vx * v0, cy + uy * uB + vy * v0],
        [cx + ux * uB + vx * v1, cy + uy * uB + vy * v1],
        [cx + ux * uA + vx * v1, cy + uy * uA + vy * v1],
        [cx + ux * uA + vx * v0, cy + uy * uA + vy * v0],
      ];

      const base = i * STEP_RISE_M;
      const height = (i + 1) * STEP_RISE_M;

      out.push({
        type: "Feature",
        id: `${hostId}-step-${i}`,
        properties: {
          type,
          level,
          host_id: hostId,
          step_index: i,
          color,
          extrusion_base: base,
          extrusion_height: height,
        },
        geometry: {
          type: "Polygon",
          coordinates: [corners],
        },
      });
    }
  }

  return { type: "FeatureCollection", features: out };
}
