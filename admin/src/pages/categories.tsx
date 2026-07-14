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

type Category = {
  id: string
  name: string
  slug: string
  sort_order: number
  subcategories_count?: number
}

function rowsOf<T>(data: unknown): T[] {
  if (!data) return []
  if (Array.isArray(data)) return data as T[]
  return ((data as { data?: T[] }).data) || []
}

export function CategoriesListPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['categories'],
    queryFn: () => listResource<Category>('categories'),
  })
  const del = useMutation({
    mutationFn: (id: string) => deleteResource('categories', id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['categories'] }),
  })

  return (
    <ResourceTable
      title="Categories"
      createTo="/categories/new"
      loading={isLoading}
      rows={rowsOf<Category>(data)}
      onDelete={(id) => del.mutate(id)}
      columns={[
        { key: 'name', header: 'Name', render: (r) => r.name },
        { key: 'slug', header: 'Slug', render: (r) => r.slug },
        { key: 'subs', header: 'Subcategories', render: (r) => r.subcategories_count ?? 0 },
        { key: 'sort', header: 'Sort', render: (r) => r.sort_order },
      ]}
    />
  )
}

export function CategoryFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const editing = Boolean(id)
  const { data } = useQuery({
    queryKey: ['categories', id],
    queryFn: () => getResource<Category>('categories', id!),
    enabled: editing,
  })
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [sortOrder, setSortOrder] = useState(0)

  useEffect(() => {
    if (data) {
      setName(data.name)
      setSlug(data.slug)
      setSortOrder(data.sort_order)
    }
  }, [data])

  const save = useMutation({
    mutationFn: () => {
      const body = { name, slug: slug || undefined, sort_order: sortOrder }
      return editing ? updateResource('categories', id!, body) : createResource('categories', body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['categories'] })
      qc.invalidateQueries({ queryKey: ['categories-options'] })
      navigate('/categories')
    },
  })

  return (
    <ResourceForm
      title={editing ? 'Edit category' : 'Create category'}
      backTo="/categories"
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
        <label>Slug</label>
        <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="optional" />
      </div>
      <div className="field">
        <label>Sort order</label>
        <input type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} />
      </div>
    </ResourceForm>
  )
}
