import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FormEvent, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  createResource,
  deleteResource,
  getResource,
  listResource,
  updateResource,
} from '../api/client'
import { ResourceForm } from '../components/ResourceForm'
import { ResourceTable } from '../components/ResourceTable'

type Place = {
  id: string
  name: string
  address?: string | null
  location: { lat: number; lng: number }
  metadata?: Record<string, unknown> | null
}

function rowsOf<T>(data: unknown): T[] {
  if (!data) return []
  if (Array.isArray(data)) return data as T[]
  return ((data as { data?: T[] }).data) || []
}

export function PlacesListPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['places'],
    queryFn: () => listResource<Place>('places'),
  })
  const del = useMutation({
    mutationFn: (id: string) => deleteResource('places', id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['places'] }),
  })

  return (
    <ResourceTable
      title="Places"
      createTo="/places/new"
      loading={isLoading}
      rows={rowsOf<Place>(data)}
      onDelete={(id) => del.mutate(id)}
      columns={[
        { key: 'name', header: 'Name', render: (r) => r.name },
        { key: 'address', header: 'Address', render: (r) => r.address || '—' },
        {
          key: 'location',
          header: 'Location',
          render: (r) =>
            `${Number(r.location?.lat).toFixed(5)}, ${Number(r.location?.lng).toFixed(5)}`,
        },
      ]}
    />
  )
}

export function PlaceFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const editing = Boolean(id)
  const { data } = useQuery({
    queryKey: ['places', id],
    queryFn: () => getResource<Place>('places', id!),
    enabled: editing,
  })

  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [lat, setLat] = useState(30.0815)
  const [lng, setLng] = useState(31.365)
  const [metadataJson, setMetadataJson] = useState('')

  useEffect(() => {
    if (!data) return
    setName(data.name || '')
    setAddress(data.address || '')
    setLat(Number(data.location?.lat ?? 30.0815))
    setLng(Number(data.location?.lng ?? 31.365))
    setMetadataJson(data.metadata ? JSON.stringify(data.metadata, null, 2) : '')
  }, [data])

  const save = useMutation({
    mutationFn: () => {
      let metadata: Record<string, unknown> | null = null
      if (metadataJson.trim()) {
        metadata = JSON.parse(metadataJson) as Record<string, unknown>
      }
      const body = {
        name,
        address: address.trim() || null,
        location: { lat, lng },
        metadata,
      }
      return editing ? updateResource('places', id!, body) : createResource('places', body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['places'] })
      qc.invalidateQueries({ queryKey: ['places-options'] })
      navigate('/places')
    },
  })

  return (
    <ResourceForm
      title={editing ? 'Edit place' : 'Create place'}
      backTo="/places"
      saving={save.isPending}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <div className="field">
        <label>Name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="City Centre Almaza" />
      </div>
      <div className="field">
        <label>Address</label>
        <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Optional street address" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field">
          <label>Latitude</label>
          <input
            type="number"
            step="any"
            value={lat}
            onChange={(e) => setLat(Number(e.target.value))}
            required
          />
        </div>
        <div className="field">
          <label>Longitude</label>
          <input
            type="number"
            step="any"
            value={lng}
            onChange={(e) => setLng(Number(e.target.value))}
            required
          />
        </div>
      </div>
      <p className="muted text-xs m-0">
        Visitor map uses this lat/lng as the map center. Match WGS84 coordinates used in Studio.
      </p>
      <div className="field">
        <label>Metadata JSON (optional)</label>
        <textarea
          rows={5}
          value={metadataJson}
          onChange={(e) => setMetadataJson(e.target.value)}
          placeholder='{ "timezone": "Africa/Cairo" }'
        />
      </div>
      {save.isError && (
        <p className="text-[var(--danger)] text-sm">
          Save failed — check metadata JSON, or whether floors still use this place (on delete).
        </p>
      )}
    </ResourceForm>
  )
}
