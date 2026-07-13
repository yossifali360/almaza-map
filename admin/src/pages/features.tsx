import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FormEvent, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../config/axios'
import {
  createResource,
  deleteResource,
  getResource,
  listResource,
  optionsResource,
  updateResource,
} from '../api/client'
import { ResourceForm } from '../components/ResourceForm'
import { ResourceTable } from '../components/ResourceTable'

type Feature = {
  id: string
  type: string
  title?: string | null
  level?: number | null
  placement_status?: string | null
  floor_id?: string | null
  store_id?: string | null
  class?: string | null
  x?: number | null
  y?: number | null
  geometry?: unknown
}
type Floor = { id: string; name: string; level: number }
type Store = { id: string; name: string; group?: { name?: string } }

function rowsOf<T>(data: unknown): T[] {
  if (!data) return []
  if (Array.isArray(data)) return data as T[]
  return ((data as { data?: T[] }).data) || []
}

export function FeaturesListPage() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['features', search],
    queryFn: () => listResource<Feature>('features', { search: search || undefined }),
  })
  const del = useMutation({
    mutationFn: (id: string) => deleteResource('features', id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['features'] }),
  })
  return (
    <div>
      <div className="mb-3">
        <input
          className="field"
          style={{ width: '100%', maxWidth: 320 }}
          placeholder="Search title / id"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <ResourceTable
        title="Features"
        createTo="/features/new"
        loading={isLoading}
        rows={rowsOf<Feature>(data)}
        onDelete={(id) => del.mutate(id)}
        columns={[
          { key: 'title', header: 'Title', render: (r) => r.title || '—' },
          { key: 'type', header: 'Type', render: (r) => r.type },
          { key: 'level', header: 'Level', render: (r) => r.level ?? '—' },
          { key: 'status', header: 'Status', render: (r) => r.placement_status || '—' },
        ]}
      />
    </div>
  )
}

export function FeatureFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const editing = Boolean(id)
  const { data } = useQuery({
    queryKey: ['features', id],
    queryFn: () => getResource<Feature>('features', id!),
    enabled: editing,
  })
  const { data: meta } = useQuery({
    queryKey: ['features-meta'],
    queryFn: async () => (await api.get('/api/v1/admin/features/meta')).data as { types: string[] },
  })
  const { data: floors } = useQuery({ queryKey: ['floors-options'], queryFn: () => optionsResource<Floor>('floors') })
  const { data: stores } = useQuery({ queryKey: ['stores-options'], queryFn: () => optionsResource<Store>('stores') })

  const [type, setType] = useState('shop')
  const [title, setTitle] = useState('')
  const [level, setLevel] = useState(0)
  const [floorId, setFloorId] = useState('')
  const [storeId, setStoreId] = useState('')
  const [status, setStatus] = useState('unplaced')
  const [geometryJson, setGeometryJson] = useState('')

  useEffect(() => {
    if (data) {
      setType(data.type)
      setTitle(data.title || '')
      setLevel(Number(data.level ?? 0))
      setFloorId(data.floor_id || '')
      setStoreId(data.store_id || '')
      setStatus(data.placement_status || 'unplaced')
      setGeometryJson(data.geometry ? JSON.stringify(data.geometry, null, 2) : '')
    }
  }, [data])

  const save = useMutation({
    mutationFn: () => {
      let geometry: unknown = undefined
      if (geometryJson.trim()) geometry = JSON.parse(geometryJson)
      const body = {
        type,
        title: title || null,
        level,
        floor_id: floorId || null,
        store_id: storeId || null,
        placement_status: status,
        geometry: geometry ?? null,
      }
      return editing ? updateResource('features', id!, body) : createResource('features', body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['features'] })
      navigate('/features')
    },
  })

  return (
    <ResourceForm
      title={editing ? 'Edit feature' : 'Create feature'}
      backTo="/features"
      saving={save.isPending}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <div className="field">
        <label>Type</label>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          {(meta?.types || ['shop', 'poi', 'path-network', 'walkable']).map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Title</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field">
        <label>Level</label>
        <input type="number" step="any" value={level} onChange={(e) => setLevel(Number(e.target.value))} />
      </div>
      <div className="field">
        <label>Floor</label>
        <select value={floorId} onChange={(e) => setFloorId(e.target.value)}>
          <option value="">—</option>
          {(floors || []).map((f) => (
            <option key={f.id} value={f.id}>
              {f.name} ({f.level})
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Store</label>
        <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
          <option value="">—</option>
          {(stores || []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.group?.name ? `${s.group.name} — ` : ''}
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Placement</label>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="unplaced">unplaced</option>
          <option value="placed">placed</option>
        </select>
      </div>
      <div className="field">
        <label>Geometry JSON</label>
        <textarea rows={8} value={geometryJson} onChange={(e) => setGeometryJson(e.target.value)} />
      </div>
      <p className="muted text-sm">Prefer drawing in Map Studio.</p>
      {save.isError && <p className="text-[var(--danger)] text-sm">Save failed</p>}
    </ResourceForm>
  )
}
