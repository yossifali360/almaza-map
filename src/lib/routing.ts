import type { IndoorFeature } from "./types";
import { getFeatureCenter } from "./filterFeatures";

type NodeId = string;

type GraphNode = {
  lng: number;
  lat: number;
  level: number;
  kind: "path" | "changer";
  changerType?: string;
  /** True when densified from an authored walk corridor LineString. */
  onLine?: boolean;
};

type Graph = {
  nodes: Map<NodeId, GraphNode>;
  edges: Map<NodeId, { to: NodeId; w: number }[]>;
};

const DEG_PER_M = 1 / 111_000;
/** Free-space grid cell size (meters). Smaller = smoother routes, slower build. */
const CELL_M = 2.8;
/** Padding around walkable bbox. */
const BOUNDS_PAD_M = 8;
/** Soft preference for corridor centerlines when both grid + lines exist. */
const PATH_LINE_BONUS = 0.85;
/** densify corridor lines every N meters */
const DENSIFY_M = 3;
/** Connect corridor ends that nearly touch. */
const ENDPOINT_LINK_M = 18;
/** Join corridors where they cross or nearly touch mid-line (T / + junctions). */
const JUNCTION_SNAP_M = 16;
/** Snap densify nodes across open hallway gaps (clear of shops). */
const NODE_SNAP_M = 22;
/** bridge disconnected corridor components up to this distance */
const BRIDGE_M = 70;
/** attach POI / entrance to nearest corridor node (large units need headroom) */
const ATTACH_M = 180;
/** horizontal distance to treat level-changers as same shaft */
const SHAFT_M = 28;
/** cost penalty for using elevator/escalator/stairs (prefer walking same floor) */
const CHANGER_COST = 0.00015;

/** Only these polygon types are walkable surfaces. */
const WALK_SURFACE_TYPES = new Set(["walkable", "walkable-block"]);

/** Non-polygon / non-blocking utility types. */
const NON_AREA_TYPES = new Set([
  "path-network",
  "routing",
  "poi",
  "landmark",
  "floor",
  "gate",
]);

/** Unit polygons that block straight-line shortcuts across open corridors. */
const OBSTACLE_TYPES = new Set([
  "shop",
  "shop-booth",
  "dining",
  "dining-booth",
  "entertainment",
  "anchor-shop",
  "anchor-entertainment",
  "facilities",
]);

function dist(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Great-circle distance in meters (accurate attach / bridge checks). */
function distM(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function metersToDeg(m: number): number {
  return m * DEG_PER_M;
}

function nodeKey(lng: number, lat: number, level: number, kind: string): NodeId {
  return `${kind}:${level.toFixed(2)}:${lng.toFixed(6)},${lat.toFixed(6)}`;
}

function addEdge(graph: Graph, a: NodeId, b: NodeId, w: number): void {
  if (a === b) return;
  if (!graph.edges.has(a)) graph.edges.set(a, []);
  if (!graph.edges.has(b)) graph.edges.set(b, []);
  const ae = graph.edges.get(a)!;
  const be = graph.edges.get(b)!;
  if (!ae.some((e) => e.to === b)) ae.push({ to: b, w });
  if (!be.some((e) => e.to === a)) be.push({ to: a, w });
}

/** Only link corridors when the connection does not cut through a shop. */
function addEdgeClear(
  graph: Graph,
  a: NodeId,
  b: NodeId,
  w: number,
  obstacles: ObstacleRing[],
  level: number
): void {
  const na = graph.nodes.get(a);
  const nb = graph.nodes.get(b);
  if (!na || !nb) return;
  if (
    segmentHitsObstacle(
      [na.lng, na.lat],
      [nb.lng, nb.lat],
      level,
      obstacles
    )
  ) {
    return;
  }
  addEdge(graph, a, b, w);
}

function ensureNode(
  graph: Graph,
  lng: number,
  lat: number,
  level: number,
  kind: GraphNode["kind"],
  changerType?: string,
  onLine?: boolean
): NodeId {
  const id = nodeKey(lng, lat, level, kind);
  if (!graph.nodes.has(id)) {
    graph.nodes.set(id, { lng, lat, level, kind, changerType, onLine });
  } else {
    const n = graph.nodes.get(id)!;
    if (changerType && !n.changerType) n.changerType = changerType;
    if (onLine) n.onLine = true;
  }
  return id;
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Exterior ring + holes: inside exterior and outside all holes. */
function pointInPolygon(lng: number, lat: number, rings: number[][][]): boolean {
  if (!rings.length || !pointInRing(lng, lat, rings[0])) return false;
  for (let h = 1; h < rings.length; h++) {
    if (pointInRing(lng, lat, rings[h])) return false;
  }
  return true;
}

function featurePolygons(f: IndoorFeature): number[][][][] {
  const g = f.geometry;
  if (!g) return [];
  if (g.type === "Polygon") return [g.coordinates as number[][][]];
  if (g.type === "MultiPolygon") return g.coordinates as number[][][][];
  return [];
}

function isObstacleFeature(f: IndoorFeature): boolean {
  const type = String(f.properties?.type || "");
  if (WALK_SURFACE_TYPES.has(type)) return false;
  if (NON_AREA_TYPES.has(type)) return false;
  return featurePolygons(f).length > 0;
}

type BBox = { minLng: number; maxLng: number; minLat: number; maxLat: number };

function expandBBox(b: BBox, padM: number): BBox {
  const pad = metersToDeg(padM);
  return {
    minLng: b.minLng - pad,
    maxLng: b.maxLng + pad,
    minLat: b.minLat - pad,
    maxLat: b.maxLat + pad,
  };
}

function bboxFromPolygons(polygons: number[][][][]): BBox | null {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let any = false;
  for (const poly of polygons) {
    for (const ring of poly) {
      for (const c of ring) {
        any = true;
        minLng = Math.min(minLng, c[0]);
        maxLng = Math.max(maxLng, c[0]);
        minLat = Math.min(minLat, c[1]);
        maxLat = Math.max(maxLat, c[1]);
      }
    }
  }
  if (!any) return null;
  return expandBBox({ minLng, maxLng, minLat, maxLat }, BOUNDS_PAD_M);
}

function pointInAnyPolygon(
  lng: number,
  lat: number,
  polygons: number[][][][]
): boolean {
  for (const poly of polygons) {
    if (pointInPolygon(lng, lat, poly)) return true;
  }
  return false;
}

/**
 * Free-space graph: walk only inside `walkable` polygons, carving out shop units.
 * Skipped on floors that already have authored walk-corridor lines (stay on those).
 */
function addFreeSpaceNetwork(graph: Graph, features: IndoorFeature[]): void {
  const levelsWithLines = new Set<number>();
  for (const f of features) {
    const isPath =
      f.properties?.class === "path" ||
      f.properties?.type === "routing" ||
      f.properties?.type === "path-network";
    if (!isPath) continue;
    const g = f.geometry;
    if (g?.type === "LineString" || g?.type === "MultiLineString") {
      levelsWithLines.add(Number(f.properties?.level ?? 0));
    }
  }

  const levels = new Set<number>();
  for (const f of features) {
    const lvl = Number(f.properties?.level ?? 0);
    if (Number.isFinite(lvl)) levels.add(lvl);
  }

  const cell = metersToDeg(CELL_M);
  const diag = cell * Math.SQRT2;

  for (const level of levels) {
    // Corridor lines are the source of truth on this floor — don't mesh beside them
    if (
      [...levelsWithLines].some((l) => Math.abs(l - level) < 0.01)
    ) {
      continue;
    }
    const parents: number[][][][] = [];
    const blocks: number[][][][] = [];
    const obstacles: number[][][][] = [];

    for (const f of features) {
      if (Math.abs(Number(f.properties?.level ?? 0) - level) > 0.01) continue;
      const type = String(f.properties?.type || "");
      const polys = featurePolygons(f);
      if (type === "walkable") {
        for (const p of polys) parents.push(p);
      } else if (type === "walkable-block") {
        for (const p of polys) blocks.push(p);
      } else if (isObstacleFeature(f)) {
        for (const p of polys) obstacles.push(p);
      }
    }

    if (!parents.length) continue;

    const bbox = bboxFromPolygons(parents);
    if (!bbox) continue;

    const nx = Math.max(1, Math.ceil((bbox.maxLng - bbox.minLng) / cell));
    const ny = Math.max(1, Math.ceil((bbox.maxLat - bbox.minLat) / cell));
    if (nx * ny > 80_000) continue;

    const requireBlocks = blocks.length > 0;
    const idAt = new Map<string, NodeId>();

    for (let ix = 0; ix < nx; ix++) {
      for (let iy = 0; iy < ny; iy++) {
        const lng = bbox.minLng + (ix + 0.5) * cell;
        const lat = bbox.minLat + (iy + 0.5) * cell;
        if (!pointInAnyPolygon(lng, lat, parents)) continue;
        if (requireBlocks && !pointInAnyPolygon(lng, lat, blocks)) continue;
        if (pointInAnyPolygon(lng, lat, obstacles)) continue;
        const id = ensureNode(graph, lng, lat, level, "path");
        idAt.set(`${ix},${iy}`, id);
      }
    }

    const neighbor = [
      [1, 0, cell],
      [0, 1, cell],
      [1, 1, diag],
      [1, -1, diag],
    ] as const;

    for (const [key, id] of idAt) {
      const [ixs, iys] = key.split(",");
      const ix = Number(ixs);
      const iy = Number(iys);
      for (const [dx, dy, w] of neighbor) {
        const other = idAt.get(`${ix + dx},${iy + dy}`);
        if (other) addEdge(graph, id, other, w);
      }
    }
  }
}

function densifySegment(
  a: [number, number],
  b: [number, number]
): [number, number][] {
  const d = dist(a, b);
  const step = metersToDeg(DENSIFY_M);
  const n = Math.max(1, Math.ceil(d / step));
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return pts;
}

function nearestNode(
  graph: Graph,
  lng: number,
  lat: number,
  level: number,
  maxDistM: number,
  kind?: GraphNode["kind"],
  preferLine = false
): NodeId | null {
  let best: NodeId | null = null;
  let bestD = maxDistM;
  let bestLine: NodeId | null = null;
  let bestLineD = maxDistM;
  for (const [id, n] of graph.nodes) {
    if (Math.abs(n.level - level) > 0.01) continue;
    if (kind && n.kind !== kind) continue;
    const d = distM([lng, lat], [n.lng, n.lat]);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
    if (preferLine && n.onLine && d < bestLineD) {
      bestLineD = d;
      bestLine = id;
    }
  }
  return preferLine && bestLine ? bestLine : best;
}

function componentsForLevel(graph: Graph, level: number): NodeId[][] {
  const ids = [...graph.nodes.entries()]
    .filter(([, n]) => Math.abs(n.level - level) < 0.01 && n.kind === "path")
    .map(([id]) => id);
  const seen = new Set<NodeId>();
  const comps: NodeId[][] = [];

  for (const start of ids) {
    if (seen.has(start)) continue;
    const q = [start];
    seen.add(start);
    const comp: NodeId[] = [];
    while (q.length) {
      const cur = q.shift()!;
      comp.push(cur);
      for (const e of graph.edges.get(cur) || []) {
        const n = graph.nodes.get(e.to);
        if (!n || n.kind !== "path") continue;
        if (Math.abs(n.level - level) > 0.01) continue;
        if (seen.has(e.to)) continue;
        seen.add(e.to);
        q.push(e.to);
      }
    }
    comps.push(comp);
  }
  return comps;
}

function bridgeComponents(
  graph: Graph,
  level: number,
  obstacles: ObstacleRing[]
): void {
  let comps = componentsForLevel(graph, level);
  let guard = 0;
  const cell = metersToDeg(Math.max(8, BRIDGE_M / 4));

  while (comps.length > 1 && guard++ < 400) {
    // Map each path node → component index
    const compOf = new Map<NodeId, number>();
    comps.forEach((comp, idx) => {
      for (const id of comp) compOf.set(id, idx);
    });

    // Spatial buckets of all path nodes on this floor
    const buckets = new Map<string, NodeId[]>();
    for (const [id, n] of graph.nodes) {
      if (n.kind !== "path" || Math.abs(n.level - level) > 0.01) continue;
      if (!compOf.has(id)) continue;
      const cx = Math.floor(n.lng / cell);
      const cy = Math.floor(n.lat / cell);
      const key = `${cx}:${cy}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(id);
    }

    let bestClear: { a: NodeId; b: NodeId; dDeg: number; dM: number } | null =
      null;
    let bestAny: { a: NodeId; b: NodeId; dDeg: number; dM: number } | null =
      null;

    const probeR = Math.ceil(metersToDeg(BRIDGE_M) / cell) + 1;

    for (const [id, n] of graph.nodes) {
      if (n.kind !== "path" || Math.abs(n.level - level) > 0.01) continue;
      const ci = compOf.get(id);
      if (ci === undefined) continue;
      const cx = Math.floor(n.lng / cell);
      const cy = Math.floor(n.lat / cell);
      for (let dx = -probeR; dx <= probeR; dx++) {
        for (let dy = -probeR; dy <= probeR; dy++) {
          const bucket = buckets.get(`${cx + dx}:${cy + dy}`);
          if (!bucket) continue;
          for (const otherId of bucket) {
            if (otherId <= id) continue;
            const cj = compOf.get(otherId);
            if (cj === undefined || cj === ci) continue;
            const o = graph.nodes.get(otherId)!;
            const dM = distM([n.lng, n.lat], [o.lng, o.lat]);
            if (dM > BRIDGE_M) continue;
            const dDeg = dist([n.lng, n.lat], [o.lng, o.lat]);
            if (!bestAny || dM < bestAny.dM) {
              bestAny = { a: id, b: otherId, dDeg, dM };
            }
            if (
              segmentHitsObstacle(
                [n.lng, n.lat],
                [o.lng, o.lat],
                level,
                obstacles
              )
            ) {
              continue;
            }
            if (!bestClear || dM < bestClear.dM) {
              bestClear = { a: id, b: otherId, dDeg, dM };
            }
          }
        }
      }
    }

    // Prefer clear hallway bridges; allow short joins that clip a shop corner
    const best =
      bestClear && bestClear.dM <= BRIDGE_M
        ? bestClear
        : bestAny && bestAny.dM <= ENDPOINT_LINK_M
          ? bestAny
          : null;
    if (!best) break;
    addEdge(graph, best.a, best.b, best.dDeg * PATH_LINE_BONUS);
    comps = componentsForLevel(graph, level);
  }
}

function linkPathEndpoints(
  graph: Graph,
  features: IndoorFeature[],
  obstacles: ObstacleRing[]
): void {
  const endpoints: { id: NodeId; level: number; lng: number; lat: number }[] =
    [];

  for (const f of features) {
    const isPath =
      f.properties?.class === "path" ||
      f.properties?.type === "routing" ||
      f.properties?.type === "path-network";
    if (!isPath) continue;
    const level = Number(f.properties?.level ?? 0);
    const g = f.geometry;
    if (!g) continue;
    const lines: number[][][] =
      g.type === "LineString"
        ? [g.coordinates]
        : g.type === "MultiLineString"
          ? g.coordinates
          : [];
    for (const line of lines) {
      if (line.length < 2) continue;
      const a = line[0] as [number, number];
      const b = line[line.length - 1] as [number, number];
      endpoints.push({
        id: ensureNode(graph, a[0], a[1], level, "path", undefined, true),
        level,
        lng: a[0],
        lat: a[1],
      });
      endpoints.push({
        id: ensureNode(graph, b[0], b[1], level, "path", undefined, true),
        level,
        lng: b[0],
        lat: b[1],
      });
    }
  }

  const tol = metersToDeg(ENDPOINT_LINK_M);
  for (let i = 0; i < endpoints.length; i++) {
    for (let j = i + 1; j < endpoints.length; j++) {
      const a = endpoints[i];
      const b = endpoints[j];
      if (Math.abs(a.level - b.level) > 0.01) continue;
      if (a.id === b.id) continue;
      const d = dist([a.lng, a.lat], [b.lng, b.lat]);
      if (d <= 0 || d > tol) continue;
      const dM = distM([a.lng, a.lat], [b.lng, b.lat]);
      // Short end-to-end snaps are trusted; longer ones must stay clear of shops
      if (dM <= 6) {
        addEdge(graph, a.id, b.id, d * PATH_LINE_BONUS);
      } else {
        addEdgeClear(graph, a.id, b.id, d * PATH_LINE_BONUS, obstacles, a.level);
      }
    }
  }
}

/**
 * Where drawn corridors cross or nearly touch, insert a junction so the
 * router can turn (spine ↔ stub) instead of zig-zagging via far endpoints.
 */
function linkPathJunctions(
  graph: Graph,
  features: IndoorFeature[],
  obstacles: ObstacleRing[]
): void {
  type Seg = {
    a: [number, number];
    b: [number, number];
    level: number;
    lineKey: string;
  };
  const segs: Seg[] = [];

  for (const f of features) {
    const isPath =
      f.properties?.class === "path" ||
      f.properties?.type === "routing" ||
      f.properties?.type === "path-network";
    if (!isPath) continue;
    const level = Number(f.properties?.level ?? 0);
    const fid = String(f.properties?.id ?? f.id ?? "");
    const g = f.geometry;
    if (!g) continue;
    const lines: number[][][] =
      g.type === "LineString"
        ? [g.coordinates]
        : g.type === "MultiLineString"
          ? g.coordinates
          : [];
    lines.forEach((line, li) => {
      for (let i = 0; i < line.length - 1; i++) {
        segs.push({
          a: line[i] as [number, number],
          b: line[i + 1] as [number, number],
          level,
          lineKey: `${fid}:${li}`,
        });
      }
    });
  }

  const snapM = JUNCTION_SNAP_M;

  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i];
      const t = segs[j];
      if (s.lineKey === t.lineKey) continue;
      if (Math.abs(s.level - t.level) > 0.01) continue;

      const junction = segmentIntersectionPoint(s.a, s.b, t.a, t.b);
      if (!junction) {
        const near = closestPointsBetweenSegments(s.a, s.b, t.a, t.b);
        if (near.distM > snapM) continue;
        // Always pair-link near-misses (including ~0 gaps). Midpoint-in-shop
        // used to skip true T-junctions at unit edges.
        const idP = ensureNode(
          graph,
          near.p[0],
          near.p[1],
          s.level,
          "path",
          undefined,
          true
        );
        const idQ = ensureNode(
          graph,
          near.q[0],
          near.q[1],
          s.level,
          "path",
          undefined,
          true
        );
        if (idP !== idQ) {
          addEdge(graph, idP, idQ, dist(near.p, near.q) * PATH_LINE_BONUS);
        }
        const wireEnds = (
          pt: [number, number],
          a: [number, number],
          b: [number, number],
          nid: NodeId
        ) => {
          const idA = ensureNode(
            graph,
            a[0],
            a[1],
            s.level,
            "path",
            undefined,
            true
          );
          const idB = ensureNode(
            graph,
            b[0],
            b[1],
            s.level,
            "path",
            undefined,
            true
          );
          addEdge(graph, nid, idA, dist(pt, a) * PATH_LINE_BONUS);
          addEdge(graph, nid, idB, dist(pt, b) * PATH_LINE_BONUS);
        };
        wireEnds(near.p, s.a, s.b, idP);
        wireEnds(near.q, t.a, t.b, idQ);
        continue;
      }

      const jid = ensureNode(
        graph,
        junction[0],
        junction[1],
        s.level,
        "path",
        undefined,
        true
      );
      const wire = (a: [number, number], b: [number, number]) => {
        const idA = ensureNode(
          graph,
          a[0],
          a[1],
          s.level,
          "path",
          undefined,
          true
        );
        const idB = ensureNode(
          graph,
          b[0],
          b[1],
          s.level,
          "path",
          undefined,
          true
        );
        // Exact crossings are trusted (drawn to meet)
        addEdge(graph, jid, idA, dist(junction, a) * PATH_LINE_BONUS);
        addEdge(graph, jid, idB, dist(junction, b) * PATH_LINE_BONUS);
      };
      wire(s.a, s.b);
      wire(t.a, t.b);
    }
  }
}

function addPathNetwork(graph: Graph, features: IndoorFeature[]): void {
  const obstacles = collectObstacleRings(features);

  for (const f of features) {
    const isPath =
      f.properties?.class === "path" ||
      f.properties?.type === "routing" ||
      f.properties?.type === "path-network";
    if (!isPath) continue;
    const level = Number(f.properties?.level ?? 0);
    const g = f.geometry;
    if (!g) continue;

    const lines: number[][][] =
      g.type === "LineString"
        ? [g.coordinates]
        : g.type === "MultiLineString"
          ? g.coordinates
          : [];

    for (const line of lines) {
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i] as [number, number];
        const b = line[i + 1] as [number, number];
        const pts = densifySegment(a, b);
        for (let p = 0; p < pts.length - 1; p++) {
          const idA = ensureNode(
            graph,
            pts[p][0],
            pts[p][1],
            level,
            "path",
            undefined,
            true
          );
          const idB = ensureNode(
            graph,
            pts[p + 1][0],
            pts[p + 1][1],
            level,
            "path",
            undefined,
            true
          );
          // Authored centerline — keep even if CAD slightly clips a corner
          addEdge(graph, idA, idB, dist(pts[p], pts[p + 1]) * PATH_LINE_BONUS);
        }
      }
    }
  }

  linkPathEndpoints(graph, features, obstacles);
  linkPathJunctions(graph, features, obstacles);
  linkNearbyLineNodes(graph, obstacles);

  const levels = new Set([...graph.nodes.values()].map((n) => n.level));
  for (const level of levels) bridgeComponents(graph, level, obstacles);
}

/** Close micro-gaps where densify nodes from different corridors almost touch. */
function linkNearbyLineNodes(graph: Graph, obstacles: ObstacleRing[]): void {
  const linkTol = metersToDeg(NODE_SNAP_M);
  const cellSize = linkTol;
  const buckets = new Map<string, NodeId[]>();
  const pathNodes = [...graph.nodes.entries()].filter(
    ([, n]) => n.kind === "path" && n.onLine
  );

  for (const [id, n] of pathNodes) {
    const cx = Math.floor(n.lng / cellSize);
    const cy = Math.floor(n.lat / cellSize);
    const key = `${n.level.toFixed(2)}:${cx}:${cy}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(id);
  }

  for (const [id, n] of pathNodes) {
    const cx = Math.floor(n.lng / cellSize);
    const cy = Math.floor(n.lat / cellSize);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const key = `${n.level.toFixed(2)}:${cx + dx}:${cy + dy}`;
        const bucket = buckets.get(key);
        if (!bucket) continue;
        for (const otherId of bucket) {
          if (otherId <= id) continue;
          const o = graph.nodes.get(otherId)!;
          if (Math.abs(o.level - n.level) > 0.01) continue;
          const d = dist([n.lng, n.lat], [o.lng, o.lat]);
          if (d > 0 && d <= linkTol) {
            addEdgeClear(
              graph,
              id,
              otherId,
              d * PATH_LINE_BONUS,
              obstacles,
              n.level
            );
          }
        }
      }
    }
  }
}

function changerCenters(features: IndoorFeature[]): {
  lng: number;
  lat: number;
  level: number;
  type: string;
  pairCode: string;
}[] {
  const out: {
    lng: number;
    lat: number;
    level: number;
    type: string;
    pairCode: string;
  }[] = [];

  for (const f of features) {
    const type = f.properties?.type || "";
    if (type !== "elevator" && type !== "escalator" && type !== "stairs") continue;
    // Entrance at front-bottom of the shaft (not polygon centroid / long side)
    const c = levelChangerEntrance(f, features) || getFeatureCenter(f);
    if (!c) continue;
    const pairCode = String(f.properties?.pair_code ?? "").trim();
    out.push({
      lng: c[0],
      lat: c[1],
      level: Number(f.properties?.level ?? 0),
      type,
      pairCode,
    });
  }
  return out;
}

function addLevelChangers(graph: Graph, features: IndoorFeature[]): void {
  const changers = changerCenters(features);
  const shaftTol = metersToDeg(SHAFT_M);
  const ids: NodeId[] = [];

  for (const c of changers) {
    const id = ensureNode(graph, c.lng, c.lat, c.level, "changer", c.type);
    ids.push(id);
    // Attach to nearest corridor node on same floor
    const pathNode = nearestNode(graph, c.lng, c.lat, c.level, 40, "path", true);
    if (pathNode) {
      const pn = graph.nodes.get(pathNode)!;
      addEdge(graph, id, pathNode, dist([c.lng, c.lat], [pn.lng, pn.lat]));
    }
  }

  // Connect vertically across floors
  for (let i = 0; i < changers.length; i++) {
    for (let j = i + 1; j < changers.length; j++) {
      const a = changers[i];
      const b = changers[j];
      if (Math.abs(a.level - b.level) < 0.01) continue;
      // Allow mall floor jumps (1st ↔ 2nd, parking, basement)
      if (Math.abs(a.level - b.level) > 2.1) continue;
      if (a.type !== b.type) continue;

      const paired =
        Boolean(a.pairCode) &&
        Boolean(b.pairCode) &&
        a.pairCode === b.pairCode;
      const horizontal = dist([a.lng, a.lat], [b.lng, b.lat]);
      // Explicit pair codes ignore distance; unpaired fall back to nearby shafts
      if (!paired && horizontal > shaftTol) continue;
      // Prefer elevators, then stairs, then escalators when both exist
      const typePenalty =
        a.type === "elevator" ? 0 : a.type === "stairs" ? 0.00001 : 0.00002;
      addEdge(
        graph,
        ids[i],
        ids[j],
        CHANGER_COST + typePenalty + (paired ? 0 : horizontal * 0.25)
      );
    }
  }
}

function buildGraph(features: IndoorFeature[]): Graph {
  const graph: Graph = { nodes: new Map(), edges: new Map() };
  addFreeSpaceNetwork(graph, features);
  addPathNetwork(graph, features);
  addLevelChangers(graph, features);
  return graph;
}

function dijkstra(graph: Graph, start: NodeId, end: NodeId): NodeId[] | null {
  const distMap = new Map<NodeId, number>();
  const prev = new Map<NodeId, NodeId>();
  const pq: { id: NodeId; d: number }[] = [{ id: start, d: 0 }];
  distMap.set(start, 0);

  while (pq.length) {
    pq.sort((a, b) => a.d - b.d);
    const cur = pq.shift()!;
    if (cur.id === end) break;
    if (cur.d > (distMap.get(cur.id) ?? Infinity)) continue;
    for (const e of graph.edges.get(cur.id) || []) {
      const nd = cur.d + e.w;
      if (nd < (distMap.get(e.to) ?? Infinity)) {
        distMap.set(e.to, nd);
        prev.set(e.to, cur.id);
        pq.push({ id: e.to, d: nd });
      }
    }
  }

  if (!distMap.has(end)) return null;
  const path: NodeId[] = [];
  let c: NodeId | undefined = end;
  while (c) {
    path.push(c);
    c = prev.get(c);
  }
  path.reverse();
  return path;
}

let cached: { featuresRef: IndoorFeature[]; graph: Graph } | null = null;

function getGraph(features: IndoorFeature[]): Graph {
  if (cached?.featuresRef === features) return cached.graph;
  const graph = buildGraph(features);
  cached = { featuresRef: features, graph };
  return graph;
}

export type RouteStep = {
  lng: number;
  lat: number;
  level: number;
  kind: "path" | "changer" | "endpoint";
  changerType?: string;
};

export type RouteResult = {
  geojson: GeoJSON.FeatureCollection;
  steps: RouteStep[];
  levels: number[];
  usedLevelChanger: boolean;
  changerTypes: string[];
};

function closestPointOnSegment(
  p: [number, number],
  a: [number, number],
  b: [number, number]
): [number, number] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-18) return [a[0], a[1]];
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return [a[0] + t * dx, a[1] + t * dy];
}

/** Closest point on a ring to a target (shop “door” facing the corridor). */
function closestPointOnRing(
  lng: number,
  lat: number,
  ring: number[][]
): [number, number] | null {
  if (!ring.length) return null;
  const p: [number, number] = [lng, lat];
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i] as [number, number];
    const b = ring[i + 1] as [number, number];
    const c = closestPointOnSegment(p, a, b);
    const d = dist(p, c);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

type PathHit = {
  pt: [number, number];
  a: [number, number];
  b: [number, number];
  distM: number;
};

function featureOuterRing(feature: IndoorFeature): number[][] | null {
  const g = feature.geometry;
  if (!g) return null;
  if (g.type === "Polygon") return g.coordinates[0] ?? null;
  if (g.type === "MultiPolygon") return g.coordinates[0]?.[0] ?? null;
  return null;
}

/** Closest point on any authored walk-corridor LineString on this floor. */
function closestPointOnPathNetwork(
  features: IndoorFeature[],
  lng: number,
  lat: number,
  level: number
): PathHit | null {
  const p: [number, number] = [lng, lat];
  let best: PathHit | null = null;

  for (const f of features) {
    const isPath =
      f.properties?.class === "path" ||
      f.properties?.type === "routing" ||
      f.properties?.type === "path-network";
    if (!isPath) continue;
    if (Math.abs(Number(f.properties?.level ?? 0) - level) > 0.01) continue;
    const g = f.geometry;
    if (!g) continue;
    const lines: number[][][] =
      g.type === "LineString"
        ? [g.coordinates]
        : g.type === "MultiLineString"
          ? g.coordinates
          : [];
    for (const line of lines) {
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i] as [number, number];
        const b = line[i + 1] as [number, number];
        const pt = closestPointOnSegment(p, a, b);
        const dM = distM(p, pt);
        if (!best || dM < best.distM) {
          best = { pt, a, b, distM: dM };
        }
      }
    }
  }
  return best;
}

/**
 * All corridor hits near a unit, sorted by distance to the unit edge.
 * (Nearest stub alone is often an orphan tip drawn into the shop.)
 */
function pathHitsNearFeature(
  features: IndoorFeature[],
  feature: IndoorFeature,
  level: number
): PathHit[] {
  const ring = featureOuterRing(feature);
  const center = getFeatureCenter(feature);
  if (!ring || ring.length < 2) {
    if (!center) return [];
    const hit = closestPointOnPathNetwork(
      features,
      center[0],
      center[1],
      level
    );
    return hit ? [hit] : [];
  }

  const hits: PathHit[] = [];
  const seen = new Set<string>();
  const pushHit = (hit: PathHit) => {
    const key = `${hit.pt[0].toFixed(7)},${hit.pt[1].toFixed(7)},${hit.a[0].toFixed(7)},${hit.b[0].toFixed(7)}`;
    if (seen.has(key)) return;
    seen.add(key);
    hits.push(hit);
  };

  for (const f of features) {
    const isPath =
      f.properties?.class === "path" ||
      f.properties?.type === "routing" ||
      f.properties?.type === "path-network";
    if (!isPath) continue;
    if (Math.abs(Number(f.properties?.level ?? 0) - level) > 0.01) continue;
    const g = f.geometry;
    if (!g) continue;
    const lines: number[][][] =
      g.type === "LineString"
        ? [g.coordinates]
        : g.type === "MultiLineString"
          ? g.coordinates
          : [];
    for (const line of lines) {
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i] as [number, number];
        const b = line[i + 1] as [number, number];
        for (let r = 0; r < ring.length - 1; r++) {
          const ra = ring[r] as [number, number];
          const rb = ring[r + 1] as [number, number];
          const near = closestPointsBetweenSegments(a, b, ra, rb);
          const onPath = closestPointOnSegment(
            [(near.p[0] + near.q[0]) / 2, (near.p[1] + near.q[1]) / 2],
            a,
            b
          );
          pushHit({ pt: onPath, a, b, distM: near.distM });
        }
        for (const end of [a, b]) {
          const onRing = closestPointOnRing(end[0], end[1], ring);
          if (!onRing) continue;
          pushHit({ pt: end, a, b, distM: distM(end, onRing) });
        }
      }
    }
  }

  hits.sort((x, y) => x.distM - y.distM);
  if (hits.length) return hits;
  if (!center) return [];
  const fallback = closestPointOnPathNetwork(
    features,
    center[0],
    center[1],
    level
  );
  return fallback ? [fallback] : [];
}

/**
 * Prefer the corridor that touches / is nearest the unit edge (stub at the
 * shop), not the corridor nearest the centroid (often the far spine).
 */
function closestPathToFeature(
  features: IndoorFeature[],
  feature: IndoorFeature,
  level: number
): PathHit | null {
  return pathHitsNearFeature(features, feature, level)[0] ?? null;
}

/** BFS size of the path component containing `start` (same floor). */
function pathComponentSize(
  graph: Graph,
  start: NodeId,
  level: number
): number {
  const seen = new Set<NodeId>();
  const q = [start];
  seen.add(start);
  while (q.length) {
    const cur = q.shift()!;
    for (const e of graph.edges.get(cur) || []) {
      if (seen.has(e.to)) continue;
      const n = graph.nodes.get(e.to);
      if (!n || n.kind !== "path") continue;
      if (Math.abs(n.level - level) > 0.01) continue;
      seen.add(e.to);
      q.push(e.to);
    }
  }
  return seen.size;
}

/** How far (m) past the nearest corridor we may look for a non-orphan one. */
const ATTACH_COMPONENT_SLACK_M = 10;
/** Components smaller than this are treated as orphan stubs. */
const ORPHAN_COMPONENT_MAX = 6;

/**
 * Prefer the closest corridor that is not an orphan stub.
 * (Do NOT prefer the largest network — that snaps to a far perimeter spine
 * and forces long loops even when a short local corridor exists.)
 */
function pickConnectedPathHit(
  graph: Graph,
  hits: PathHit[],
  level: number,
  maxDistM: number
): PathHit | null {
  if (!hits.length) return null;
  const nearest = hits[0];
  if (nearest.distM > maxDistM) return null;

  const limit = Math.min(hits.length, 40);
  const sized: { hit: PathHit; size: number }[] = [];
  let maxSize = 0;

  for (let i = 0; i < limit; i++) {
    const hit = hits[i];
    if (hit.distM > maxDistM) break;
    if (hit.distM > nearest.distM + ATTACH_COMPONENT_SLACK_M) break;
    const nearId =
      nearestNode(graph, hit.pt[0], hit.pt[1], level, 10, "path", true) ||
      nearestNode(graph, hit.pt[0], hit.pt[1], level, 10, "path");
    const size = nearId ? pathComponentSize(graph, nearId, level) : 0;
    sized.push({ hit, size });
    if (size > maxSize) maxSize = size;
  }

  const orphanCap = Math.max(
    ORPHAN_COMPONENT_MAX,
    Math.floor(maxSize * 0.03)
  );
  const usable = sized.filter((s) => s.size >= orphanCap);
  const pool = usable.length ? usable : sized;
  // Closest among usable (non-orphan) hits
  pool.sort((a, b) => a.hit.distM - b.hit.distM);
  return pool[0]?.hit ?? nearest;
}

/**
 * Snap onto a path hit: wire into the segment and nearby densify nodes so we
 * don't have to walk out to a far segment endpoint first.
 *
 * Uses addEdge (not clear): authored corridors often enter shop polygons at
 * the door stub — clear-checks would leave the attach node orphaned.
 */
function attachAtPathHit(graph: Graph, hit: PathHit, level: number): NodeId {
  const id = ensureNode(
    graph,
    hit.pt[0],
    hit.pt[1],
    level,
    "path",
    undefined,
    true
  );
  const idA = ensureNode(
    graph,
    hit.a[0],
    hit.a[1],
    level,
    "path",
    undefined,
    true
  );
  const idB = ensureNode(
    graph,
    hit.b[0],
    hit.b[1],
    level,
    "path",
    undefined,
    true
  );
  addEdge(graph, id, idA, dist(hit.pt, hit.a) * PATH_LINE_BONUS);
  addEdge(graph, id, idB, dist(hit.pt, hit.b) * PATH_LINE_BONUS);

  // Link to densify nodes that lie on this same segment (not a parallel spine)
  const linkR = metersToDeg(8);
  for (const [nid, n] of graph.nodes) {
    if (nid === id || n.kind !== "path" || !n.onLine) continue;
    if (Math.abs(n.level - level) > 0.01) continue;
    const onSeg = closestPointOnSegment([n.lng, n.lat], hit.a, hit.b);
    if (distM([n.lng, n.lat], onSeg) > 1.2) continue;
    const d = dist(hit.pt, [n.lng, n.lat]);
    if (d > 0 && d <= linkR) {
      addEdge(graph, id, nid, d * PATH_LINE_BONUS);
    }
  }
  return id;
}

function attachToClosestPath(
  graph: Graph,
  features: IndoorFeature[],
  lng: number,
  lat: number,
  level: number,
  maxDistM: number,
  forFeature?: IndoorFeature
): NodeId | null {
  if (forFeature) {
    const hits = pathHitsNearFeature(features, forFeature, level);
    const hit = pickConnectedPathHit(graph, hits, level, maxDistM);
    if (hit) return attachAtPathHit(graph, hit, level);
  }
  const byPoint = closestPointOnPathNetwork(features, lng, lat, level);
  if (byPoint && byPoint.distM <= maxDistM) {
    return attachAtPathHit(graph, byPoint, level);
  }
  return (
    nearestNode(graph, lng, lat, level, maxDistM, "path", true) ||
    nearestNode(graph, lng, lat, level, maxDistM, "path")
  );
}

/**
 * Where the drawn route should meet a POI: on the unit edge facing the
 * corridor (not the deep centroid, which cuts diagonally through the shop).
 */
function featureApproachPoint(
  feature: IndoorFeature,
  towardLng: number,
  towardLat: number
): [number, number] | null {
  const g = feature.geometry;
  if (!g) return getFeatureCenter(feature);
  if (g.type === "Point") return g.coordinates as [number, number];
  if (g.type === "Polygon") {
    return (
      closestPointOnRing(towardLng, towardLat, g.coordinates[0]) ||
      getFeatureCenter(feature)
    );
  }
  if (g.type === "MultiPolygon") {
    const ring = g.coordinates[0]?.[0];
    if (ring) {
      return (
        closestPointOnRing(towardLng, towardLat, ring) ||
        getFeatureCenter(feature)
      );
    }
  }
  return getFeatureCenter(feature);
}

function cross(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number
): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segmentsIntersect(
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number]
): boolean {
  const d1 = cross(a[0], a[1], b[0], b[1], c[0], c[1]);
  const d2 = cross(a[0], a[1], b[0], b[1], d[0], d[1]);
  const d3 = cross(c[0], c[1], d[0], d[1], a[0], a[1]);
  const d4 = cross(c[0], c[1], d[0], d[1], b[0], b[1]);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
      ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  return false;
}

/** Intersection point of two segments, or null if they don't cross. */
function segmentIntersectionPoint(
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number]
): [number, number] | null {
  if (!segmentsIntersect(a, b, c, d)) return null;
  const den = (a[0] - b[0]) * (c[1] - d[1]) - (a[1] - b[1]) * (c[0] - d[0]);
  if (Math.abs(den) < 1e-18) return null;
  const t =
    ((a[0] - c[0]) * (c[1] - d[1]) - (a[1] - c[1]) * (c[0] - d[0])) / den;
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}

/** Closest points between two segments (for near-miss T-junctions). */
function closestPointsBetweenSegments(
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number]
): { p: [number, number]; q: [number, number]; distM: number } {
  const opts = [
    { p: a, q: closestPointOnSegment(a, c, d) },
    { p: b, q: closestPointOnSegment(b, c, d) },
    { p: closestPointOnSegment(c, a, b), q: c },
    { p: closestPointOnSegment(d, a, b), q: d },
  ];
  let best = opts[0];
  let bestD = distM(best.p, best.q);
  for (let i = 1; i < opts.length; i++) {
    const dM = distM(opts[i].p, opts[i].q);
    if (dM < bestD) {
      bestD = dM;
      best = opts[i];
    }
  }
  return { p: best.p, q: best.q, distM: bestD };
}

type ObstacleRing = { level: number; ring: number[][] };

function pointInObstacles(
  lng: number,
  lat: number,
  level: number,
  obstacles: ObstacleRing[],
  excludeRing?: number[][] | null
): boolean {
  for (const o of obstacles) {
    if (Math.abs(o.level - level) > 0.01) continue;
    if (excludeRing && o.ring === excludeRing) continue;
    if (pointInRing(lng, lat, o.ring)) return true;
  }
  return false;
}

function collectObstacleRings(features: IndoorFeature[]): ObstacleRing[] {
  const out: ObstacleRing[] = [];
  for (const f of features) {
    const type = String(f.properties?.type || "");
    if (!OBSTACLE_TYPES.has(type)) continue;
    const level = Number(f.properties?.level ?? 0);
    const g = f.geometry;
    if (!g) continue;
    if (g.type === "Polygon") {
      out.push({ level, ring: g.coordinates[0] });
    } else if (g.type === "MultiPolygon") {
      for (const poly of g.coordinates) {
        if (poly[0]) out.push({ level, ring: poly[0] });
      }
    }
  }
  return out;
}

function segmentHitsObstacle(
  a: [number, number],
  b: [number, number],
  level: number,
  obstacles: ObstacleRing[],
  excludeRing?: number[][] | null
): boolean {
  // Mid / quarter samples catch chords that pierce a shop without matching an edge pair
  const samples: [number, number][] = [
    [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    [(a[0] * 3 + b[0]) / 4, (a[1] * 3 + b[1]) / 4],
    [(a[0] + b[0] * 3) / 4, (a[1] + b[1] * 3) / 4],
  ];
  for (const p of samples) {
    if (pointInObstacles(p[0], p[1], level, obstacles, excludeRing)) return true;
  }
  for (const o of obstacles) {
    if (Math.abs(o.level - level) > 0.01) continue;
    if (excludeRing && o.ring === excludeRing) continue;
    const ring = o.ring;
    for (let i = 0; i < ring.length - 1; i++) {
      const c = ring[i] as [number, number];
      const d = ring[i + 1] as [number, number];
      if (segmentsIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

/**
 * Drop U-turn / backtrack nodes (go right then immediately back left).
 * Never shortcut through a shop polygon.
 */
function removeBacktracks(
  steps: RouteStep[],
  obstacles: ObstacleRing[]
): RouteStep[] {
  if (steps.length < 3) return steps;
  const out = steps.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1];
      const b = out[i];
      const c = out[i + 1];
      if (Math.abs(a.level - b.level) > 0.01 || Math.abs(b.level - c.level) > 0.01) {
        continue;
      }
      if (a.kind === "changer" || b.kind === "changer" || c.kind === "changer") {
        continue;
      }
      const ab: [number, number] = [b.lng - a.lng, b.lat - a.lat];
      const bc: [number, number] = [c.lng - b.lng, c.lat - b.lat];
      const abLen = Math.hypot(ab[0], ab[1]);
      const bcLen = Math.hypot(bc[0], bc[1]);
      if (abLen < 1e-12 || bcLen < 1e-12) {
        out.splice(i, 1);
        changed = true;
        break;
      }
      const dot = (ab[0] * bc[0] + ab[1] * bc[1]) / (abLen * bcLen);
      if (
        dot < -0.55 &&
        distM([a.lng, a.lat], [c.lng, c.lat]) <
          distM([a.lng, a.lat], [b.lng, b.lat]) &&
        !segmentHitsObstacle(
          [a.lng, a.lat],
          [c.lng, c.lat],
          a.level,
          obstacles
        )
      ) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}

/**
 * String-pull: skip zig-zag mesh nodes when a straight line across open
 * corridor space does not cross shop / unit polygons (same floor only).
 */
function pullRouteStraight(
  steps: RouteStep[],
  obstacles: ObstacleRing[]
): RouteStep[] {
  if (steps.length <= 2) return steps;
  const out: RouteStep[] = [steps[0]];
  let i = 0;
  while (i < steps.length - 1) {
    let best = i + 1;
    const a = steps[i];
    for (let j = i + 2; j < steps.length; j++) {
      const b = steps[j];
      // Never shortcut across a floor change or through a level-changer stop
      if (Math.abs(a.level - b.level) > 0.01) break;
      let blockedByChanger = false;
      for (let k = i + 1; k < j; k++) {
        if (steps[k].kind === "changer") {
          blockedByChanger = true;
          break;
        }
      }
      if (blockedByChanger) break;
      if (
        !segmentHitsObstacle(
          [a.lng, a.lat],
          [b.lng, b.lat],
          a.level,
          obstacles
        )
      ) {
        best = j;
      } else {
        // further skips likely also blocked once we hit an obstacle
        break;
      }
    }
    out.push(steps[best]);
    i = best;
  }
  return out;
}

function featureKey(f: IndoorFeature): string {
  return String(f.properties?.id ?? f.id ?? "");
}

function isLevelChangerType(type: string | undefined): boolean {
  return type === "elevator" || type === "escalator" || type === "stairs";
}

/**
 * Entrance on the elevator/stairs footprint: midpoint of the short “front”
 * edge (center-bottom of the shaft), not a long side.
 * Prefers the short edge nearest a walk corridor when available.
 */
function levelChangerEntrance(
  feature: IndoorFeature,
  features?: IndoorFeature[]
): [number, number] | null {
  const ring = featureOuterRing(feature);
  if (!ring || ring.length < 4) return getFeatureCenter(feature);

  type Edge = { a: [number, number]; b: [number, number]; mid: [number, number]; len: number };
  const edges: Edge[] = [];
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i] as [number, number];
    const b = ring[i + 1] as [number, number];
    const len = dist(a, b);
    if (len < 1e-12) continue;
    edges.push({
      a,
      b,
      mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      len,
    });
  }
  if (!edges.length) return getFeatureCenter(feature);

  const maxLen = Math.max(...edges.map((e) => e.len));
  // Short edges ≈ door face (≤ 55% of longest side)
  let shorts = edges.filter((e) => e.len <= maxLen * 0.55 + 1e-12);
  if (!shorts.length) {
    // Nearly square — take the southernmost edge as "bottom"
    shorts = [...edges].sort((x, y) => x.mid[1] - y.mid[1]).slice(0, 1);
  }

  const level = Number(feature.properties?.level ?? 0);
  if (features?.length) {
    let best = shorts[0];
    let bestD = Infinity;
    for (const e of shorts) {
      const hit = closestPointOnPathNetwork(features, e.mid[0], e.mid[1], level);
      const d = hit ? hit.distM : 1e9;
      // Prefer short edge nearest corridor; break ties with lower lat (bottom)
      const score = d * 1000 + e.mid[1];
      if (score < bestD) {
        bestD = score;
        best = e;
      }
    }
    return best.mid;
  }

  // No path context: lowest-latitude short edge = visual bottom
  shorts.sort((a, b) => a.mid[1] - b.mid[1]);
  return shorts[0].mid;
}

/** Doors used to enter a unit: gates for shops; front-bottom for level changers. */
function entrancesForFeature(
  features: IndoorFeature[],
  feature: IndoorFeature
): [number, number][] {
  const type = String(feature.properties?.type || "");
  if (isLevelChangerType(type)) {
    const door = levelChangerEntrance(feature, features);
    return door ? [door] : [];
  }
  const gates = gatesForHost(features, featureKey(feature));
  const coords: [number, number][] = [];
  for (const g of gates) {
    const c = gateCoord(g);
    if (c) coords.push(c);
  }
  return coords;
}

/** Entrance gates authored on a unit (`host_feature_id`). */
function gatesForHost(
  features: IndoorFeature[],
  hostId: string
): IndoorFeature[] {
  if (!hostId) return [];
  return features.filter((g) => {
    if (String(g.properties?.type || "") !== "gate") return false;
    return String(g.properties?.host_feature_id ?? "") === hostId;
  });
}

function gateCoord(g: IndoorFeature): [number, number] | null {
  if (g.geometry?.type === "Point") {
    return g.geometry.coordinates as [number, number];
  }
  const x = g.properties?.x;
  const y = g.properties?.y;
  if (x != null && y != null) return [Number(x), Number(y)];
  return getFeatureCenter(g);
}

export function computeRoute(
  features: IndoorFeature[],
  from: IndoorFeature,
  to: IndoorFeature
): RouteResult | null {
  const graph = getGraph(features);
  const fromDoors = entrancesForFeature(features, from);
  const toDoors = entrancesForFeature(features, to);
  // Shops need gates; elevators/stairs/escalators use front-bottom center
  if (!fromDoors.length || !toDoors.length) return null;

  const fromLevel = Number(from.properties?.level ?? 0);
  const toLevel = Number(to.properties?.level ?? 0);

  type Candidate = {
    route: NodeId[];
    fromDoor: [number, number];
    toDoor: [number, number];
    start2: NodeId;
    end2: NodeId;
    cost: number;
  };
  let best: Candidate | null = null;

  for (const fromDoor of fromDoors) {
    const start2 = attachToClosestPath(
      graph,
      features,
      fromDoor[0],
      fromDoor[1],
      fromLevel,
      ATTACH_M
    );
    if (!start2) continue;

    for (const toDoor of toDoors) {
      const end2 = attachToClosestPath(
        graph,
        features,
        toDoor[0],
        toDoor[1],
        toLevel,
        ATTACH_M
      );
      if (!end2) continue;

      let route = dijkstra(graph, start2, end2);
      if (!route || route.length < 2) {
        if (Math.abs(fromLevel - toLevel) < 0.01) {
          bridgeComponents(
            graph,
            fromLevel,
            collectObstacleRings(features)
          );
          route = dijkstra(graph, start2, end2);
        }
      }
      if (!route || route.length < 2) continue;

      let cost = 0;
      for (let i = 0; i < route.length - 1; i++) {
        const edges = graph.edges.get(route[i]) || [];
        const e = edges.find((x) => x.to === route[i + 1]);
        cost += e?.w ?? dist(
          [graph.nodes.get(route[i])!.lng, graph.nodes.get(route[i])!.lat],
          [graph.nodes.get(route[i + 1])!.lng, graph.nodes.get(route[i + 1])!.lat]
        );
      }
      cost +=
        0.00001 *
        (distM(fromDoor, [
          graph.nodes.get(start2)!.lng,
          graph.nodes.get(start2)!.lat,
        ]) +
          distM(toDoor, [
            graph.nodes.get(end2)!.lng,
            graph.nodes.get(end2)!.lat,
          ]));

      if (!best || cost < best.cost) {
        best = { route, fromDoor, toDoor, start2, end2, cost };
      }
    }
  }

  if (!best) return null;

  const { route, fromDoor, toDoor, start2, end2 } = best;
  const startN = graph.nodes.get(start2)!;
  const endN = graph.nodes.get(end2)!;
  const obstaclesEarly = collectObstacleRings(features);
  const fromRing = featureOuterRing(from);
  const toRing = featureOuterRing(to);

  // Door → corridor must not cut through other shops
  let fromStart: [number, number] = [fromDoor[0], fromDoor[1]];
  if (
    segmentHitsObstacle(
      fromStart,
      [startN.lng, startN.lat],
      fromLevel,
      obstaclesEarly,
      fromRing
    )
  ) {
    fromStart = [startN.lng, startN.lat];
  }
  let toEnd: [number, number] = [toDoor[0], toDoor[1]];
  if (
    segmentHitsObstacle(
      [endN.lng, endN.lat],
      toEnd,
      toLevel,
      obstaclesEarly,
      toRing
    )
  ) {
    toEnd = [endN.lng, endN.lat];
  }

  const steps: RouteStep[] = [
    {
      lng: fromStart[0],
      lat: fromStart[1],
      level: fromLevel,
      kind: "endpoint",
    },
  ];

  let usedLevelChanger = false;
  const levels = new Set<number>([fromLevel]);
  const changerTypes = new Set<string>();
  let prevLevel = fromLevel;

  for (const id of route) {
    const n = graph.nodes.get(id)!;
    steps.push({
      lng: n.lng,
      lat: n.lat,
      level: n.level,
      kind: n.kind,
      changerType: n.changerType,
    });
    levels.add(n.level);
    if (n.kind === "changer") {
      usedLevelChanger = true;
      if (n.changerType) changerTypes.add(n.changerType);
    }
    if (Math.abs(n.level - prevLevel) > 0.01) usedLevelChanger = true;
    prevLevel = n.level;
  }

  steps.push({
    lng: toEnd[0],
    lat: toEnd[1],
    level: toLevel,
    kind: "endpoint",
  });
  levels.add(toLevel);

  // Drop consecutive near-duplicates
  const cleaned: RouteStep[] = [];
  for (const s of steps) {
    const last = cleaned[cleaned.length - 1];
    if (
      !last ||
      dist([last.lng, last.lat], [s.lng, s.lat]) > 1e-9 ||
      Math.abs(last.level - s.level) > 0.01
    ) {
      cleaned.push(s);
    }
  }

  const obstacles = collectObstacleRings(features);
  const usedLine = route.some((id) => graph.nodes.get(id)?.onLine);
  const smoothed = removeBacktracks(cleaned, obstacles);
  const pulled = usedLine ? smoothed : pullRouteStraight(smoothed, obstacles);
  const coords = pulled.map((s) => [s.lng, s.lat] as [number, number]);

  return {
    geojson: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {
            type: "route",
            usedLevelChanger,
            levels: [...levels],
            changerTypes: [...changerTypes],
          },
          geometry: { type: "LineString", coordinates: coords },
        },
      ],
    },
    steps: pulled,
    levels: [...levels].sort((a, b) => a - b),
    usedLevelChanger,
    changerTypes: [...changerTypes],
  };
}

export type RouteFailReason =
  | "no-corridors"
  | "from-no-gates"
  | "to-no-gates"
  | "from-unreachable"
  | "to-unreachable"
  | "disconnected"
  | "unknown";

/** Why computeRoute returned null — for UI hints. */
export function explainNoRoute(
  features: IndoorFeature[],
  from: IndoorFeature,
  to: IndoorFeature
): RouteFailReason {
  const fromDoors = entrancesForFeature(features, from);
  const toDoors = entrancesForFeature(features, to);
  if (!fromDoors.length) {
    return isLevelChangerType(String(from.properties?.type || ""))
      ? "from-unreachable"
      : "from-no-gates";
  }
  if (!toDoors.length) {
    return isLevelChangerType(String(to.properties?.type || ""))
      ? "to-unreachable"
      : "to-no-gates";
  }

  const fromC = fromDoors[0];
  const toC = toDoors[0];
  if (!fromC || !toC) return "unknown";

  const fromLevel = Number(from.properties?.level ?? 0);
  const toLevel = Number(to.properties?.level ?? 0);

  const hasPaths = features.some((f) => {
    const isPath =
      f.properties?.class === "path" ||
      f.properties?.type === "routing" ||
      f.properties?.type === "path-network";
    if (!isPath) return false;
    const g = f.geometry;
    return g?.type === "LineString" || g?.type === "MultiLineString";
  });
  if (!hasPaths) {
    const hasWalkable = features.some(
      (f) => f.properties?.type === "walkable"
    );
    if (!hasWalkable) return "no-corridors";
  }

  const graph = getGraph(features);
  const start = attachToClosestPath(
    graph,
    features,
    fromC[0],
    fromC[1],
    fromLevel,
    ATTACH_M
  );
  const end = attachToClosestPath(
    graph,
    features,
    toC[0],
    toC[1],
    toLevel,
    ATTACH_M
  );
  if (!start) return "from-unreachable";
  if (!end) return "to-unreachable";
  const route = dijkstra(graph, start, end);
  if (!route || route.length < 2) return "disconnected";
  return "unknown";
}

export function noRouteHint(reason: RouteFailReason): string {
  switch (reason) {
    case "no-corridors":
      return "No walk corridors on the map yet. In Map Studio draw Walk corridor / Walk curve near both places (and connect them).";
    case "from-no-gates":
      return "From has no entrance gate. In Map Studio: Select the place → Gate tool → click the unit edge.";
    case "to-no-gates":
      return "To has no entrance gate. In Map Studio: Select the place → Gate tool → click the unit edge.";
    case "from-unreachable":
      return "From gate is too far from any walk corridor. Draw a Walk corridor closer to the gate.";
    case "to-unreachable":
      return "To gate is too far from any walk corridor. Draw a Walk corridor closer to the gate.";
    case "disconnected":
      return "From and To gates attach to corridor lines that do not join. Connect the corridors in Map Studio.";
    default:
      return "No walkable route found. Add gates on both places and connect them with Walk corridor lines.";
  }
}

/** Pre-build the corridor graph so the first route click is responsive. */
export function warmupRoutingGraph(features: IndoorFeature[]): void {
  cached = null;
  getGraph(features);
}
