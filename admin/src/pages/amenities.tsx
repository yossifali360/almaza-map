import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { FormEvent, useEffect, useState } from 'react'
import {
  createResource,
  deleteResource,
  getResource,
  listResource,
  updateResource,
} from '../api/client'
import { ResourceForm } from '../components/ResourceForm'
import { ResourceTable } from '../components/ResourceTable'

type Amenity = { id: string; title: string; icon_url?: string | null }

function unwrapList<T>(data: unknown): T[] {
  if (!data) return []
  if (Array.isArray(data)) return data as T[]
  if (typeof data === 'object' && data !== null && 'data' in data) {
    return ((data as { data: T[] }).data) || []
  }
  return []
}

export function AmenitiesListPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['amenities'],
    queryFn: () => listResource<Amenity>('amenities'),
  })
  const del = useMutation({
    mutationFn: (id: string) => deleteResource('amenities', id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['amenities'] }),
  })
  const rows = unwrapList<Amenity>(data)

  return (
    <ResourceTable
      title="Amenities"
      createTo="/amenities/new"
      loading={isLoading}
      rows={rows}
      onDelete={(id) => del.mutate(id)}
      columns={[
        { key: 'id', header: 'ID', render: (r) => <code className="text-xs">{r.id}</code> },
        { key: 'title', header: 'Title', render: (r) => r.title },
        {
          key: 'icon',
          header: 'Icon',
          render: (r) => (r.icon_url ? <img src={r.icon_url} alt="" className="h-8 w-8 object-contain" /> : '—'),
        },
      ]}
    />
  )
}

export function AmenityFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const editing = Boolean(id)
  const { data } = useQuery({
    queryKey: ['amenities', id],
    queryFn: () => getResource<Amenity>('amenities', id!),
    enabled: editing,
  })
  const [title, setTitle] = useState('')
  const [customId, setCustomId] = useState('')
  const [icon, setIcon] = useState<File | null>(null)

  useEffect(() => {
    if (data) setTitle(data.title)
  }, [data])

  const save = useMutation({
    mutationFn: async () => {
      const fd = new FormData()
      fd.append('title', title)
      if (!editing && customId) fd.append('id', customId)
      if (icon) fd.append('icon', icon)
      if (editing) return updateResource('amenities', id!, fd)
      return createResource('amenities', fd)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['amenities'] })
      navigate('/amenities')
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    save.mutate()
  }

  return (
    <ResourceForm title={editing ? 'Edit amenity' : 'Create amenity'} backTo="/amenities" onSubmit={onSubmit} saving={save.isPending}>
      {!editing && (
        <div className="field">
          <label>ID (optional)</label>
          <input value={customId} onChange={(e) => setCustomId(e.target.value)} placeholder="uuid or slug" />
        </div>
      )}
      <div className="field">
        <label>Title</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} required />
      </div>
      <div className="field">
        <label>Icon</label>
        <input type="file" accept="image/*" onChange={(e) => setIcon(e.target.files?.[0] ?? null)} />
      </div>
      {save.isError && <p className="text-[var(--danger)] text-sm">Save failed</p>}
    </ResourceForm>
  )
}

// fix edit link base — ResourceTable uses createTo incorrectly for edit path
export function amenityEditPath(id: string) {
  return `/amenities/${encodeURIComponent(id)}/edit`
}

export function AmenityEditLink({ id }: { id: string }) {
  return <Link to={amenityEditPath(id)}>Edit</Link>
}
