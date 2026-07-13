import { api } from '../../config/axios'

export type StudioContext = {
  place: { id?: string; name?: string; lng: number; lat: number }
  floors: { id: string; level: number; name: string; anchors?: { lat: number; lng: number }[] | null }[]
  stores: {
    id: string
    name: string
    group_id?: string | null
    group_name?: string | null
    color?: string | null
    logo_url?: string | null
    is_elevator?: boolean
    is_stairs?: boolean
    is_escalator?: boolean
  }[]
}

export async function fetchStudioContext() {
  const { data } = await api.get<StudioContext>('/api/v1/admin/studio/context')
  return data
}

export async function fetchStudioFeatures(level: number) {
  const { data } = await api.get('/api/v1/admin/studio/features', {
    params: { level, placed_only: 1 },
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
