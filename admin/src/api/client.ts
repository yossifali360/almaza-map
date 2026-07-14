import { api } from '../config/axios'

export type Paginated<T> = {
  data: T[]
  meta?: {
    current_page: number
    last_page: number
    per_page: number
    total: number
  }
  links?: unknown
}

export async function login(token: string) {
  const { data } = await api.post<{ ok: boolean; token: string }>('/api/v1/admin/login', { token })
  return data
}

export async function fetchDashboard() {
  const { data } = await api.get('/api/v1/admin/dashboard')
  return data as Record<string, number>
}

export async function seedMap() {
  const { data } = await api.post('/api/v1/admin/seed')
  return data
}

export async function listResource<T>(path: string, params?: Record<string, unknown>) {
  const { data } = await api.get(`/api/v1/admin/${path}`, { params })
  return data as Paginated<T> | { data: T[] }
}

export async function getResource<T>(path: string, id: string) {
  const { data } = await api.get(`/api/v1/admin/${path}/${encodeURIComponent(id)}`)
  return (data.data ?? data) as T
}

export async function createResource<T>(path: string, body: unknown) {
  const { data } = await api.post(`/api/v1/admin/${path}`, body)
  return (data.data ?? data) as T
}

export async function updateResource<T>(path: string, id: string, body: unknown) {
  // PHP does not populate uploaded files on real PUT — spoof via POST for FormData.
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    body.append('_method', 'PUT')
    const { data } = await api.post(`/api/v1/admin/${path}/${encodeURIComponent(id)}`, body)
    return (data.data ?? data) as T
  }
  const { data } = await api.put(`/api/v1/admin/${path}/${encodeURIComponent(id)}`, body)
  return (data.data ?? data) as T
}

export async function deleteResource(path: string, id: string) {
  await api.delete(`/api/v1/admin/${path}/${encodeURIComponent(id)}`)
}

export async function optionsResource<T>(path: string) {
  const { data } = await api.get(`/api/v1/admin/${path}/options`)
  return (data.data ?? data) as T[]
}
