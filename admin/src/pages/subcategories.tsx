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

type Category = { id: string; name: string }
type Subcategory = {
  id: string
  name: string
  slug: string
  sort_order: number
  category_id: string
  category?: { id: string; name: string }
}

function rowsOf<T>(data: unknown): T[] {
  if (!data) return []
  if (Array.isArray(data)) return data as T[]
  return ((data as { data?: T[] }).data) || []
}

export function SubcategoriesListPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['subcategories'],
    queryFn: () => listResource<Subcategory>('subcategories'),
  })
  const del = useMutation({
    mutationFn: (id: string) => deleteResource('subcategories', id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['subcategories'] }),
  })

  return (
    <ResourceTable
      title="Subcategories"
      createTo="/subcategories/new"
      loading={isLoading}
      rows={rowsOf<Subcategory>(data)}
      onDelete={(id) => del.mutate(id)}
      columns={[
        { key: 'name', header: 'Name', render: (r) => r.name },
        { key: 'category', header: 'Category', render: (r) => r.category?.name || r.category_id },
        { key: 'slug', header: 'Slug', render: (r) => r.slug },
        { key: 'sort', header: 'Sort', render: (r) => r.sort_order },
      ]}
    />
  )
}

export function SubcategoryFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const editing = Boolean(id)
  const { data } = useQuery({
    queryKey: ['subcategories', id],
    queryFn: () => getResource<Subcategory>('subcategories', id!),
    enabled: editing,
  })
  const { data: categories } = useQuery({
    queryKey: ['categories-options'],
    queryFn: () => optionsResource<Category>('categories'),
  })
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [sortOrder, setSortOrder] = useState(0)
  const [categoryId, setCategoryId] = useState('')

  useEffect(() => {
    if (data) {
      setName(data.name)
      setSlug(data.slug)
      setSortOrder(data.sort_order)
      setCategoryId(data.category_id)
    } else if (categories?.length && !categoryId) {
      setCategoryId(categories[0].id)
    }
  }, [data, categories])

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name,
        slug: slug || undefined,
        sort_order: sortOrder,
        category_id: categoryId,
      }
      return editing
        ? updateResource('subcategories', id!, body)
        : createResource('subcategories', body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['subcategories'] })
      qc.invalidateQueries({ queryKey: ['subcategories-options'] })
      navigate('/subcategories')
    },
  })

  return (
    <ResourceForm
      title={editing ? 'Edit subcategory' : 'Create subcategory'}
      backTo="/subcategories"
      saving={save.isPending}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <div className="field">
        <label>Category</label>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
          <option value="" disabled>
            Select category…
          </option>
          {(categories || []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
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
