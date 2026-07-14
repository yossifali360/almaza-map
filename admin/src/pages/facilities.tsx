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

type Facility = {
  id: string
  name: string
  slug: string
  sort_order: number
  description?: string | null
  icon_url?: string | null
}

function rowsOf<T>(data: unknown): T[] {
  if (!data) return []
  if (Array.isArray(data)) return data as T[]
  return ((data as { data?: T[] }).data) || []
}

export function FacilitiesListPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['facilities'],
    queryFn: () => listResource<Facility>('facilities'),
  })
  const del = useMutation({
    mutationFn: (id: string) => deleteResource('facilities', id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['facilities'] }),
  })

  return (
    <ResourceTable
      title="Facilities"
      createTo="/facilities/new"
      loading={isLoading}
      rows={rowsOf<Facility>(data)}
      onDelete={(id) => del.mutate(id)}
      columns={[
        {
          key: 'icon',
          header: 'Icon',
          render: (r) =>
            r.icon_url ? <img src={r.icon_url} alt="" className="h-8 w-8 object-contain" /> : '—',
        },
        { key: 'name', header: 'Name', render: (r) => r.name },
        { key: 'slug', header: 'Slug', render: (r) => r.slug },
        { key: 'sort', header: 'Sort', render: (r) => r.sort_order },
      ]}
    />
  )
}

export function FacilityFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const editing = Boolean(id)
  const { data } = useQuery({
    queryKey: ['facilities', id],
    queryFn: () => getResource<Facility>('facilities', id!),
    enabled: editing,
  })
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [sortOrder, setSortOrder] = useState(0)
  const [description, setDescription] = useState('')
  const [icon, setIcon] = useState<File | null>(null)

  useEffect(() => {
    if (data) {
      setName(data.name)
      setSlug(data.slug)
      setSortOrder(data.sort_order)
      setDescription(data.description || '')
    }
  }, [data])

  const save = useMutation({
    mutationFn: async () => {
      const fd = new FormData()
      fd.append('name', name)
      if (slug) fd.append('slug', slug)
      fd.append('sort_order', String(sortOrder))
      if (description) fd.append('description', description)
      if (icon) fd.append('icon', icon)
      return editing ? updateResource('facilities', id!, fd) : createResource('facilities', fd)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['facilities'] })
      qc.invalidateQueries({ queryKey: ['facilities-options'] })
      navigate('/facilities')
    },
  })

  return (
    <ResourceForm
      title={editing ? 'Edit facility' : 'Create facility'}
      backTo="/facilities"
      saving={save.isPending}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <div className="field">
        <label>Name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Toilet, ATM, Prayer room…" />
      </div>
      <div className="field">
        <label>Slug</label>
        <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="optional" />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
      </div>
      <div className="field">
        <label>Sort order</label>
        <input type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} />
      </div>
      <div className="field">
        <label>Icon</label>
        <input type="file" accept="image/*" onChange={(e) => setIcon(e.target.files?.[0] ?? null)} />
        {data?.icon_url && !icon && (
          <img src={data.icon_url} alt="" className="mt-2 h-10 w-10 object-contain" />
        )}
      </div>
      {save.isError && <p className="text-[var(--danger)] text-sm">Save failed</p>}
    </ResourceForm>
  )
}
