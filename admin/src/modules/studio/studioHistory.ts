import { deleteStudioFeature, saveStudioFeature } from './api'
import type { CurveNode } from './curveMath'

export type StudioHistorySnap = {
  draftFeatures: GeoJSON.Feature[]
  features: GeoJSON.Feature[]
  curveNodes?: CurveNode[]
}

const MAX = 60

export function cloneSnap(snap: StudioHistorySnap): StudioHistorySnap {
  return JSON.parse(JSON.stringify(snap)) as StudioHistorySnap
}

export function featureId(f: GeoJSON.Feature): string {
  return String(f.id ?? f.properties?.id ?? '')
}

/** Recreate / delete server features so the map matches a history snapshot. */
export async function reconcileFeatures(
  previous: GeoJSON.Feature[],
  next: GeoJSON.Feature[],
): Promise<void> {
  const prevMap = new Map<string, GeoJSON.Feature>(
    previous.map((f) => [featureId(f), f] as const).filter(([id]) => Boolean(id)),
  )
  const nextMap = new Map<string, GeoJSON.Feature>(
    next.map((f) => [featureId(f), f] as const).filter(([id]) => Boolean(id)),
  )

  for (const [id] of prevMap) {
    if (!id || nextMap.has(id)) continue
    try {
      await deleteStudioFeature(id)
    } catch {
      /* already gone */
    }
  }

  for (const [id, f] of nextMap) {
    if (!id || prevMap.has(id)) continue
    const p = (f.properties || {}) as Record<string, unknown>
    await saveStudioFeature({
      id,
      type: String(p.type || 'shop'),
      class: (p.class as string | null) ?? null,
      level: Number(p.level ?? 0),
      floor_id: (p.floor_id as string | null) ?? null,
      store_id: (p.store_id as string | null) ?? null,
      facility_id: (p.facility_id as string | null) ?? null,
      title: (p.title as string | null) ?? null,
      x: p.x != null ? Number(p.x) : null,
      y: p.y != null ? Number(p.y) : null,
      geometry: f.geometry,
      placement_status: 'placed',
      metadata: (p.metadata as Record<string, unknown>) || undefined,
      properties_extra: (p.properties_extra as Record<string, unknown>) || undefined,
    })
  }
}

export class StudioHistory {
  private stack: StudioHistorySnap[] = []
  private index = -1
  applying = false

  get canUndo() {
    return this.index > 0
  }

  get canRedo() {
    return this.index >= 0 && this.index < this.stack.length - 1
  }

  reset(snap: StudioHistorySnap) {
    this.stack = [cloneSnap(snap)]
    this.index = 0
  }

  push(snap: StudioHistorySnap) {
    if (this.applying) return
    const next = cloneSnap(snap)
    const cur = this.stack[this.index]
    if (cur && JSON.stringify(cur) === JSON.stringify(next)) return
    this.stack = this.stack.slice(0, this.index + 1)
    this.stack.push(next)
    while (this.stack.length > MAX) {
      this.stack.shift()
    }
    this.index = this.stack.length - 1
  }

  undo(): StudioHistorySnap | null {
    if (!this.canUndo) return null
    this.index -= 1
    return cloneSnap(this.stack[this.index])
  }

  redo(): StudioHistorySnap | null {
    if (!this.canRedo) return null
    this.index += 1
    return cloneSnap(this.stack[this.index])
  }
}
