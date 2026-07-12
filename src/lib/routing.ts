import type { IndoorFeature } from "./types";
import { getFeatureCenter } from "./filterFeatures";

type NodeId = string;

type GraphNode = {
  lng: number;
  lat: number;
  level: number;
  kind: "path" | "changer";
  changerType?: string;
};

type Graph = {
  nodes: Map<NodeId, GraphNode>;
  edges: Map<NodeId, { to: NodeId; w: number }[]>;
};

const DEG_PER_M = 1 / 111_000;
/** densify corridor lines every N meters */
const DENSIFY_M = 4;
/** snap/link nearby path nodes on same floor */
const LINK_M = 8;
/** bridge disconnected corridor components up to this distance */
const BRIDGE_M = 28;
/** attach POI / entrance to nearest corridor node */
const ATTACH_M = 60;
/** horizontal distance to treat level-changers as same shaft */
const SHAFT_M = 28;
/** cost penalty for using elevator/escalator (prefer walking same floor) */
const CHANGER_COST = 0.00015;

function dist(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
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

function ensureNode(
  graph: Graph,
  lng: number,
  lat: number,
  level: number,
  kind: GraphNode["kind"],
  changerType?: string
): NodeId {
  const id = nodeKey(lng, lat, level, kind);
  if (!graph.nodes.has(id)) {
    graph.nodes.set(id, { lng, lat, level, kind, changerType });
  } else if (changerType && !graph.nodes.get(id)!.changerType) {
    graph.nodes.get(id)!.changerType = changerType;
  }
  return id;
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
  kind?: GraphNode["kind"]
): NodeId | null {
  const maxD = metersToDeg(maxDistM);
  let best: NodeId | null = null;
  let bestD = maxD;
  for (const [id, n] of graph.nodes) {
    if (Math.abs(n.level - level) > 0.01) continue;
    if (kind && n.kind !== kind) continue;
    const d = dist([lng, lat], [n.lng, n.lat]);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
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

function bridgeComponents(graph: Graph, level: number): void {
  const bridgeTol = metersToDeg(BRIDGE_M);
  let comps = componentsForLevel(graph, level);
  let guard = 0;

  while (comps.length > 1 && guard++ < 300) {
    // Representative samples per component keep bridging fast
    const samples = comps.map((comp) => {
      if (comp.length <= 40) return comp;
      const step = Math.ceil(comp.length / 40);
      const out: NodeId[] = [];
      for (let i = 0; i < comp.length; i += step) out.push(comp[i]);
      return out;
    });

    let best: { a: NodeId; b: NodeId; d: number } | null = null;
    for (let i = 0; i < samples.length; i++) {
      for (let j = i + 1; j < samples.length; j++) {
        for (const a of samples[i]) {
          for (const b of samples[j]) {
            const na = graph.nodes.get(a)!;
            const nb = graph.nodes.get(b)!;
            const d = dist([na.lng, na.lat], [nb.lng, nb.lat]);
            if (!best || d < best.d) best = { a, b, d };
          }
        }
      }
    }
    if (!best || best.d > bridgeTol) break;
    addEdge(graph, best.a, best.b, best.d);
    comps = componentsForLevel(graph, level);
  }
}

function linkNearbyPathNodes(graph: Graph): void {
  const linkTol = metersToDeg(LINK_M);
  const cellSize = linkTol;
  const buckets = new Map<string, NodeId[]>();

  const pathNodes = [...graph.nodes.entries()].filter(
    ([, n]) => n.kind === "path"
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
          const d = dist([n.lng, n.lat], [o.lng, o.lat]);
          if (d > 0 && d <= linkTol) addEdge(graph, id, otherId, d);
        }
      }
    }
  }
}

function addPathNetwork(graph: Graph, features: IndoorFeature[]): void {
  for (const f of features) {
    const isPath =
      f.properties?.class === "path" || f.properties?.type === "routing";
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
          const idA = ensureNode(graph, pts[p][0], pts[p][1], level, "path");
          const idB = ensureNode(
            graph,
            pts[p + 1][0],
            pts[p + 1][1],
            level,
            "path"
          );
          addEdge(graph, idA, idB, dist(pts[p], pts[p + 1]));
        }
      }
    }
  }

  linkNearbyPathNodes(graph);

  const levels = new Set(
    [...graph.nodes.values()].map((n) => n.level)
  );
  for (const level of levels) bridgeComponents(graph, level);
}

function changerCenters(features: IndoorFeature[]): {
  lng: number;
  lat: number;
  level: number;
  type: string;
}[] {
  const out: {
    lng: number;
    lat: number;
    level: number;
    type: string;
  }[] = [];

  for (const f of features) {
    const type = f.properties?.type || "";
    if (type !== "elevator" && type !== "escalator") continue;
    // Prefer point icons; also accept polygons as shafts
    const c = getFeatureCenter(f);
    if (!c) continue;
    out.push({
      lng: c[0],
      lat: c[1],
      level: Number(f.properties?.level ?? 0),
      type,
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
    const pathNode = nearestNode(graph, c.lng, c.lat, c.level, 40, "path");
    if (pathNode) {
      const pn = graph.nodes.get(pathNode)!;
      addEdge(graph, id, pathNode, dist([c.lng, c.lat], [pn.lng, pn.lat]));
    }
  }

  // Connect vertically: same shaft (close horizontally), different floors
  for (let i = 0; i < changers.length; i++) {
    for (let j = i + 1; j < changers.length; j++) {
      const a = changers[i];
      const b = changers[j];
      if (Math.abs(a.level - b.level) < 0.01) continue;
      // Allow mall floor jumps (1st ↔ 2nd, parking, basement)
      if (Math.abs(a.level - b.level) > 2.1) continue;
      const horizontal = dist([a.lng, a.lat], [b.lng, b.lat]);
      if (horizontal > shaftTol) continue;
      // Prefer elevator shafts slightly over escalators when both exist
      const typePenalty =
        a.type === "elevator" || b.type === "elevator" ? 0 : 0.00002;
      addEdge(
        graph,
        ids[i],
        ids[j],
        CHANGER_COST + typePenalty + horizontal * 0.25
      );
    }
  }
}

function buildGraph(features: IndoorFeature[]): Graph {
  const graph: Graph = { nodes: new Map(), edges: new Map() };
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

export function computeRoute(
  features: IndoorFeature[],
  from: IndoorFeature,
  to: IndoorFeature
): RouteResult | null {
  const graph = getGraph(features);
  const fromC = getFeatureCenter(from);
  const toC = getFeatureCenter(to);
  if (!fromC || !toC) return null;

  const fromLevel = Number(from.properties?.level ?? 0);
  const toLevel = Number(to.properties?.level ?? 0);

  const start = nearestNode(graph, fromC[0], fromC[1], fromLevel, ATTACH_M);
  const end = nearestNode(graph, toC[0], toC[1], toLevel, ATTACH_M);
  if (!start || !end) return null;

  const route = dijkstra(graph, start, end);
  if (!route || route.length < 2) return null;

  const steps: RouteStep[] = [
    {
      lng: fromC[0],
      lat: fromC[1],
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
    lng: toC[0],
    lat: toC[1],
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

  const coords = cleaned.map((s) => [s.lng, s.lat] as [number, number]);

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
    steps: cleaned,
    levels: [...levels].sort((a, b) => a - b),
    usedLevelChanger,
    changerTypes: [...changerTypes],
  };
}

/** Invalidate cached graph (e.g. after data reload). */
export function clearRouteCache(): void {
  cached = null;
}

/** Pre-build the corridor graph so the first route click is responsive. */
export function warmupRoutingGraph(features: IndoorFeature[]): void {
  cached = null;
  getGraph(features);
}
