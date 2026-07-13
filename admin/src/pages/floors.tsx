import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FormEvent, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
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

type Floor = {
  id: string
  place_id: string
  level: number
  name: string
  floorplan_image_url?: string | null
  anchors?: unknown
  place?: { name?: string }
}
type Place = { id: string; name: string }

function rowsOf<T>(data: unknown): T[] {
  if (!data) return []
  if (Array.isArray(data)) return data as T[]
  return ((data as { data?: T[] }).data) || []
}

export function FloorsListPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['floors'], queryFn: () => listResource<Floor>('floors') })
  const del = useMutation({
    mutationFn: (id: string) => deleteResource('floors', id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['floors'] }),
  })
  return (
    <ResourceTable
      title="Floors"
      createTo="/floors/new"
      loading={isLoading}
      rows={rowsOf<Floor>(data)}
      onDelete={(id) => del.mutate(id)}
      columns={[
        { key: 'name', header: 'Name', render: (r) => r.name },
        { key: 'level', header: 'Level', render: (r) => r.level },
        { key: 'place', header: 'Place', render: (r) => r.place?.name || r.place_id },
      ]}
    />
  )
}

export function FloorFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const editing = Boolean(id)
  const { data } = useQuery({
    queryKey: ['floors', id],
    queryFn: () => getResource<Floor>('floors', id!),
    enabled: editing,
  })
  const { data: places } = useQuery({
    queryKey: ['places-options'],
    queryFn: () => optionsResource<Place>('places'),
  })
  const [placeId, setPlaceId] = useState('')
  const [level, setLevel] = useState(0)
  const [name, setName] = useState('')
  const [floorplan, setFloorplan] = useState('')
  const [anchorsJson, setAnchorsJson] = useState('')

  useEffect(() => {
    if (data) {
      setPlaceId(data.place_id)
      setLevel(Number(data.level))
      setName(data.name)
      setFloorplan(data.floorplan_image_url || '')
      setAnchorsJson(data.anchors ? JSON.stringify(data.anchors, null, 2) : '')
    } else if (places?.length && !placeId) {
      setPlaceId(places[0].id)
    }
  }, [data, places])

  const save = useMutation({
    mutationFn: () => {
      let anchors: unknown = undefined
      if (anchorsJson.trim()) anchors = JSON.parse(anchorsJson)
      const body = {
        place_id: placeId,
        level,
        name,
        floorplan_image_url: floorplan || null,
        anchors: anchors ?? null,
      }
      return editing ? updateResource('floors', id!, body) : createResource('floors', body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['floors'] })
      navigate('/floors')
    },
  })

  return (
    <ResourceForm
      title={editing ? 'Edit floor' : 'Create floor'}
      backTo="/floors"
      saving={save.isPending}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <div className="field">
        <label>Place</label>
        <select value={placeId} onChange={(e) => setPlaceId(e.target.value)} required>
          {(places || []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="field">
        <label>Level (Z)</label>
        <input type="number" step="any" value={level} onChange={(e) => setLevel(Number(e.target.value))} required />
      </div>
      <div className="field">
        <label>Floorplan image URL</label>
        <input value={floorplan} onChange={(e) => setFloorplan(e.target.value)} />
      </div>
      <div className="field">
        <label>Anchors JSON</label>
        <textarea rows={6} value={anchorsJson} onChange={(e) => setAnchorsJson(e.target.value)} />
      </div>
      {save.isError && <p className="text-[var(--danger)] text-sm">Save failed (check anchors JSON)</p>}
    </ResourceForm>
  )
}
