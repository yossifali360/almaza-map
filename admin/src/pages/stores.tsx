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

type Store = {
  id: string
  name: string
  group_id: string
  amenity_id?: string | null
  logo_url?: string | null
  group?: { name?: string }
}
type Group = { id: string; name: string }
type Amenity = { id: string; title: string }

function rowsOf<T>(data: unknown): T[] {
  if (!data) return []
  if (Array.isArray(data)) return data as T[]
  return ((data as { data?: T[] }).data) || []
}

export function StoresListPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['stores'], queryFn: () => listResource<Store>('stores') })
  const del = useMutation({
    mutationFn: (id: string) => deleteResource('stores', id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['stores'] }),
  })
  return (
    <ResourceTable
      title="Stores"
      createTo="/stores/new"
      loading={isLoading}
      rows={rowsOf<Store>(data)}
      onDelete={(id) => del.mutate(id)}
      columns={[
        { key: 'name', header: 'Name', render: (r) => r.name },
        { key: 'group', header: 'Group', render: (r) => r.group?.name || r.group_id },
        {
          key: 'logo',
          header: 'Logo',
          render: (r) => (r.logo_url ? <img src={r.logo_url} alt="" className="h-8 w-8 object-contain" /> : '—'),
        },
      ]}
    />
  )
}

export function StoreFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const editing = Boolean(id)
  const { data } = useQuery({
    queryKey: ['stores', id],
    queryFn: () => getResource<Store>('stores', id!),
    enabled: editing,
  })
  const { data: groups } = useQuery({ queryKey: ['groups-options'], queryFn: () => optionsResource<Group>('groups') })
  const { data: amenities } = useQuery({
    queryKey: ['amenities-options'],
    queryFn: () => optionsResource<Amenity>('amenities'),
  })
  const [name, setName] = useState('')
  const [groupId, setGroupId] = useState('')
  const [amenityId, setAmenityId] = useState('')
  const [logo, setLogo] = useState<File | null>(null)

  useEffect(() => {
    if (data) {
      setName(data.name)
      setGroupId(data.group_id)
      setAmenityId(data.amenity_id || '')
    } else if (groups?.length && !groupId) {
      setGroupId(groups[0].id)
    }
  }, [data, groups])

  const save = useMutation({
    mutationFn: async () => {
      const fd = new FormData()
      fd.append('name', name)
      fd.append('group_id', groupId)
      if (amenityId) fd.append('amenity_id', amenityId)
      if (logo) fd.append('logo', logo)
      return editing ? updateResource('stores', id!, fd) : createResource('stores', fd)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['stores'] })
      navigate('/stores')
    },
  })

  return (
    <ResourceForm
      title={editing ? 'Edit store' : 'Create store'}
      backTo="/stores"
      saving={save.isPending}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <div className="field">
        <label>Name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="field">
        <label>Group</label>
        <select value={groupId} onChange={(e) => setGroupId(e.target.value)} required>
          {(groups || []).map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Amenity</label>
        <select value={amenityId} onChange={(e) => setAmenityId(e.target.value)}>
          <option value="">— none —</option>
          {(amenities || []).map((a) => (
            <option key={a.id} value={a.id}>
              {a.title}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Logo</label>
        <input type="file" accept="image/*" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} />
      </div>
    </ResourceForm>
  )
}
