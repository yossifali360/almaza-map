import { api } from '../../config/axios'

export type StudioContext = {
  place: {
    id?: string
    name?: string
    address?: string | null
    location?: { lat: number; lng: number }
    metadata?: Record<string, unknown> | null
    /** Flat aliases kept for map boot (same as location) */
    lng: number
    lat: number
  }
  floors: { id: string; level: number; name: string; anchors?: { lat: number; lng: number }[] | null }[]
  stores: {
    id: string
    name: string
    color?: string | null
    logo_url?: string | null
  }[]
  facilities: {
    id: string
    name: string
    icon_url?: string | null
  }[]
}

export async function fetchStudioContext() {
  const { data } = await api.get<StudioContext>('/api/v1/admin/studio/context')
  return data
}

export async function fetchStudioFeatures(opts: {
  level?: number
  floorId?: string
}) {
  const { data } = await api.get('/api/v1/admin/studio/features', {
    params: {
      ...(opts.floorId ? { floor_id: opts.floorId } : {}),
      ...(opts.level != null && Number.isFinite(opts.level) ? { level: opts.level } : {}),
      placed_only: 1,
    },
  })
  return data as GeoJSON.FeatureCollection
}

export async function saveStudioFeature(body: Record<string, unknown>) {
  const { data } = await api.post('/api/v1/admin/studio/features', body)
  return data
}

export async function updateStudioFeature(id: string, body: Record<string, unknown>) {
  const { data } = await api.put(`/api/v1/admin/studio/features/${encodeURIComponent(id)}`, body)
  return data
}

export async function deleteStudioFeature(id: string) {
  await api.delete(`/api/v1/admin/studio/features/${encodeURIComponent(id)}`)
}
