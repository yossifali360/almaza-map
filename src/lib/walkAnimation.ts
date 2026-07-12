import type { Map as MapLibreMap } from "maplibre-gl";
import type { RouteStep } from "./routing";

export type WalkStatus = "idle" | "playing" | "paused" | "done";

export type WalkFrame = {
  lng: number;
  lat: number;
  bearing: number;
  level: number;
  trail: [number, number][];
  progress: number;
  /** Current floor leg index (0-based) */
  legIndex: number;
  legCount: number;
};

export type FloorTransitionInfo = {
  fromLevel: number;
  toLevel: number;
  lng: number;
  lat: number;
  changerType?: string;
};

/**
 * App runs the fade: fade out → call switchFloor() → fade in.
 * Must resolve only after the fade-in has finished.
 */
export type FloorTransitionHandler = (
  info: FloorTransitionInfo,
  controls: { switchFloor: () => void }
) => Promise<void>;

export type WalkAnimationOptions = {
  map: MapLibreMap;
  steps: RouteStep[];
  /** meters per second along the route (map demo speed) */
  speedMps?: number;
  pitch?: number;
  zoom?: number;
  onFloorChange?: (level: number) => void;
  onFloorTransition?: FloorTransitionHandler;
  onProgress?: (t: number) => void;
  onStatus?: (status: WalkStatus) => void;
  onFrame?: (frame: WalkFrame) => void;
  /** Called when the active floor leg changes (for route line filtering) */
  onLegChange?: (leg: {
    level: number;
    coordinates: [number, number][];
    legIndex: number;
    legCount: number;
  }) => void;
};

type Sample = {
  lng: number;
  lat: number;
  level: number;
  bearing: number;
  kind: RouteStep["kind"];
  changerType?: string;
  distM: number;
};

type Leg = {
  level: number;
  samples: Sample[];
  totalDist: number;
};

const DEG_M = 111_000;

function distM(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) * DEG_M;
}

function bearingDeg(a: [number, number], b: [number, number]): number {
  const dLng = b[0] - a[0];
  const dLat = b[1] - a[1];
  return (Math.atan2(dLng, dLat) * 180) / Math.PI;
}

function samplesForSteps(steps: RouteStep[]): Sample[] {
  if (steps.length === 0) return [];
  const samples: Sample[] = [];
  let cumulative = 0;

  for (let i = 0; i < steps.length; i++) {
    const cur = steps[i];
    const next = steps[i + 1];
    const bearing = next
      ? bearingDeg([cur.lng, cur.lat], [next.lng, next.lat])
      : samples[samples.length - 1]?.bearing || 0;

    if (i > 0) {
      const prev = steps[i - 1];
      cumulative += distM([prev.lng, prev.lat], [cur.lng, cur.lat]);
    }

    samples.push({
      lng: cur.lng,
      lat: cur.lat,
      level: cur.level,
      bearing,
      kind: cur.kind,
      changerType: cur.changerType,
      distM: cumulative,
    });
  }

  return samples;
}

/** Split the full route into same-floor walking legs at level changes. */
export function splitRouteLegs(steps: RouteStep[]): RouteStep[][] {
  if (steps.length === 0) return [];
  const legs: RouteStep[][] = [];
  let current: RouteStep[] = [steps[0]];

  for (let i = 1; i < steps.length; i++) {
    const prev = steps[i - 1];
    const cur = steps[i];
    if (Math.abs(prev.level - cur.level) > 0.01) {
      legs.push(current);
      current = [cur];
    } else {
      current.push(cur);
    }
  }
  legs.push(current);
  return legs;
}

function buildLegs(steps: RouteStep[]): Leg[] {
  return splitRouteLegs(steps)
    .map((legSteps) => {
      const samples = samplesForSteps(legSteps);
      return {
        level: legSteps[0]?.level ?? 0,
        samples,
        totalDist: samples[samples.length - 1]?.distM || 0,
      };
    })
    .filter((leg) => leg.samples.length >= 1);
}

function interpolateAt(samples: Sample[], dist: number): Sample {
  if (samples.length === 1) return samples[0];
  if (dist <= samples[0].distM) return samples[0];
  const last = samples[samples.length - 1];
  if (dist >= last.distM) return last;

  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (dist >= a.distM && dist <= b.distM) {
      const span = Math.max(b.distM - a.distM, 1e-6);
      const t = (dist - a.distM) / span;
      return {
        lng: a.lng + (b.lng - a.lng) * t,
        lat: a.lat + (b.lat - a.lat) * t,
        level: a.level,
        bearing: b.bearing,
        kind: a.kind,
        changerType: a.changerType || b.changerType,
        distM: dist,
      };
    }
  }
  return last;
}

function trailUpTo(samples: Sample[], dist: number): [number, number][] {
  const pts: [number, number][] = [];
  for (const s of samples) {
    if (s.distM <= dist) pts.push([s.lng, s.lat]);
    else break;
  }
  const cur = interpolateAt(samples, dist);
  const last = pts[pts.length - 1];
  if (!last || last[0] !== cur.lng || last[1] !== cur.lat) {
    pts.push([cur.lng, cur.lat]);
  }
  return pts.length >= 2 ? pts : pts.concat([[cur.lng, cur.lat]]);
}

function legCoordinates(leg: Leg): [number, number][] {
  return leg.samples.map((s) => [s.lng, s.lat]);
}

export class WalkAnimation {
  private map: MapLibreMap;
  private legs: Leg[];
  private speedMps: number;
  private pitch: number;
  private zoom: number;
  private onFloorChange?: (level: number) => void;
  private onFloorTransition?: FloorTransitionHandler;
  private onProgress?: (t: number) => void;
  private onStatus?: (status: WalkStatus) => void;
  private onFrame?: (frame: WalkFrame) => void;
  private onLegChange?: WalkAnimationOptions["onLegChange"];

  private raf = 0;
  private status: WalkStatus = "idle";
  private legIndex = 0;
  private dist = 0;
  private lastTs = 0;
  private transitioning = false;
  private coveredBeforeLeg = 0;

  constructor(opts: WalkAnimationOptions) {
    this.map = opts.map;
    this.legs = buildLegs(opts.steps);
    this.speedMps = opts.speedMps ?? 12;
    this.pitch = opts.pitch ?? 50;
    this.zoom = opts.zoom ?? 18.5;
    this.onFloorChange = opts.onFloorChange;
    this.onFloorTransition = opts.onFloorTransition;
    this.onProgress = opts.onProgress;
    this.onStatus = opts.onStatus;
    this.onFrame = opts.onFrame;
    this.onLegChange = opts.onLegChange;
  }

  getStatus(): WalkStatus {
    return this.status;
  }

  get totalDistance(): number {
    return this.legs.reduce((sum, leg) => sum + Math.max(leg.totalDist, 0.01), 0);
  }

  play(): void {
    if (this.legs.length === 0) return;
    if (this.status === "done") {
      this.legIndex = 0;
      this.dist = 0;
      this.coveredBeforeLeg = 0;
    }
    this.status = "playing";
    this.onStatus?.("playing");
    this.lastTs = 0;
    this.emitLegChange();
    const leg = this.legs[this.legIndex];
    if (leg) this.onFloorChange?.(leg.level);
    this.tick();
  }

  pause(): void {
    if (this.status !== "playing" || this.transitioning) return;
    this.status = "paused";
    this.onStatus?.("paused");
    cancelAnimationFrame(this.raf);
  }

  stop(): void {
    this.status = "idle";
    this.onStatus?.("idle");
    this.legIndex = 0;
    this.dist = 0;
    this.coveredBeforeLeg = 0;
    this.lastTs = 0;
    this.transitioning = false;
    cancelAnimationFrame(this.raf);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.status = "idle";
    this.transitioning = false;
  }

  private setStatus(s: WalkStatus) {
    this.status = s;
    this.onStatus?.(s);
  }

  private emitLegChange(): void {
    const leg = this.legs[this.legIndex];
    if (!leg) return;
    this.onLegChange?.({
      level: leg.level,
      coordinates: legCoordinates(leg),
      legIndex: this.legIndex,
      legCount: this.legs.length,
    });
  }

  private overallProgress(): number {
    const total = Math.max(this.totalDistance, 1e-6);
    const leg = this.legs[this.legIndex];
    const within = Math.min(this.dist, leg?.totalDist ?? 0);
    return Math.min(1, (this.coveredBeforeLeg + within) / total);
  }

  private tick = (ts?: number): void => {
    if (this.status !== "playing" || this.transitioning) return;
    const now = ts ?? performance.now();
    if (!this.lastTs) this.lastTs = now;
    const dt = Math.min(0.05, (now - this.lastTs) / 1000);
    this.lastTs = now;

    const leg = this.legs[this.legIndex];
    if (!leg) {
      this.setStatus("done");
      return;
    }

    // Very short legs (elevator-only) still advance
    const legDist = Math.max(leg.totalDist, 0.01);
    this.dist += this.speedMps * dt;

    if (this.dist >= legDist) {
      this.dist = legDist;
      this.renderFrame(false);

      const next = this.legs[this.legIndex + 1];
      if (next && Math.abs(next.level - leg.level) > 0.01) {
        void this.runFloorTransition(leg, next);
        return;
      }
      if (next) {
        // Same-floor continuation (rare) — just advance
        this.coveredBeforeLeg += legDist;
        this.legIndex += 1;
        this.dist = 0;
        this.emitLegChange();
        this.lastTs = 0;
        this.raf = requestAnimationFrame(this.tick);
        return;
      }

      this.setStatus("done");
      return;
    }

    this.renderFrame(false);
    this.raf = requestAnimationFrame(this.tick);
  };

  private async runFloorTransition(fromLeg: Leg, toLeg: Leg): Promise<void> {
    this.transitioning = true;
    cancelAnimationFrame(this.raf);

    const fromEnd = fromLeg.samples[fromLeg.samples.length - 1];
    const toStart = toLeg.samples[0];

    const info: FloorTransitionInfo = {
      fromLevel: fromLeg.level,
      toLevel: toLeg.level,
      lng: toStart?.lng ?? fromEnd.lng,
      lat: toStart?.lat ?? fromEnd.lat,
      changerType: fromEnd?.changerType || toStart?.changerType,
    };

    // Hold camera on the arrival elevator while fading
    this.renderFrame(true);

    const switchFloor = () => {
      this.coveredBeforeLeg += Math.max(fromLeg.totalDist, 0.01);
      this.legIndex += 1;
      this.dist = 0;
      this.onFloorChange?.(toLeg.level);
      this.emitLegChange();
      this.renderFrame(true);
    };

    try {
      if (this.onFloorTransition) {
        await this.onFloorTransition(info, { switchFloor });
      } else {
        switchFloor();
      }
    } catch (e) {
      console.warn("[walk transition]", e);
      switchFloor();
    }

    if (this.status !== "playing") {
      this.transitioning = false;
      return;
    }

    this.transitioning = false;
    this.lastTs = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private renderFrame(jump: boolean): void {
    const leg = this.legs[this.legIndex];
    if (!leg || leg.samples.length === 0) return;

    const sample = interpolateAt(leg.samples, this.dist);
    const progress = this.overallProgress();
    this.onProgress?.(progress);

    const trail = trailUpTo(leg.samples, this.dist);
    const frame: WalkFrame = {
      lng: sample.lng,
      lat: sample.lat,
      bearing: sample.bearing,
      level: leg.level,
      trail,
      progress,
      legIndex: this.legIndex,
      legCount: this.legs.length,
    };
    this.onFrame?.(frame);

    const cam = {
      center: [sample.lng, sample.lat] as [number, number],
      bearing: sample.bearing || this.map.getBearing(),
      pitch: this.pitch,
      zoom: this.zoom,
      duration: jump ? 0 : 80,
      essential: true,
    };

    if (jump) this.map.jumpTo(cam);
    else this.map.easeTo(cam);
  }
}
