import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FormEvent, useEffect, useMemo, useState } from 'react'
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

type Shop = {
  id: string
  name: string
  subcategory_id: string
  logo_url?: string | null
  subcategory?: {
    name?: string
    category_id?: string
    category?: { name?: string }
  }
}
type Category = { id: string; name: string }
type Subcategory = { id: string; name: string; category_id: string }

function rowsOf<T>(data: unknown): T[] {
  if (!data) return []
  if (Array.isArray(data)) return data as T[]
  return ((data as { data?: T[] }).data) || []
}

export function ShopsListPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['stores'], queryFn: () => listResource<Shop>('stores') })
  const del = useMutation({
    mutationFn: (id: string) => deleteResource('stores', id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['stores'] }),
  })
  return (
    <ResourceTable
      title="Shops"
      createTo="/shops/new"
      loading={isLoading}
      rows={rowsOf<Shop>(data)}
      onDelete={(id) => del.mutate(id)}
      columns={[
        { key: 'name', header: 'Name', render: (r) => r.name },
        {
          key: 'category',
          header: 'Category',
          render: (r) => r.subcategory?.category?.name || '—',
        },
        {
          key: 'subcategory',
          header: 'Subcategory',
          render: (r) => r.subcategory?.name || r.subcategory_id || '—',
        },
        {
          key: 'logo',
          header: 'Logo',
          render: (r) => (r.logo_url ? <img src={r.logo_url} alt="" className="h-8 w-8 object-contain" /> : '—'),
        },
      ]}
    />
  )
}

export function ShopFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const editing = Boolean(id)
  const { data } = useQuery({
    queryKey: ['stores', id],
    queryFn: () => getResource<Shop>('stores', id!),
    enabled: editing,
  })
  const { data: categories } = useQuery({
    queryKey: ['categories-options'],
    queryFn: () => optionsResource<Category>('categories'),
  })
  const { data: allSubcategories } = useQuery({
    queryKey: ['subcategories-options'],
    queryFn: () => optionsResource<Subcategory>('subcategories'),
  })

  const [name, setName] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [subcategoryId, setSubcategoryId] = useState('')
  const [logo, setLogo] = useState<File | null>(null)

  const subcategories = useMemo(
    () => (allSubcategories || []).filter((s) => !categoryId || s.category_id === categoryId),
    [allSubcategories, categoryId],
  )

  useEffect(() => {
    if (data) {
      setName(data.name)
      setSubcategoryId(data.subcategory_id || '')
      if (data.subcategory?.category_id) {
        setCategoryId(data.subcategory.category_id)
      }
      return
    }
    if (categories?.length && !categoryId) setCategoryId(categories[0].id)
  }, [data, categories])

  useEffect(() => {
    if (!subcategoryId) return
    const stillValid = subcategories.some((s) => s.id === subcategoryId)
    if (!stillValid) setSubcategoryId('')
  }, [categoryId, subcategories, subcategoryId])

  useEffect(() => {
    if (subcategoryId || !subcategories.length) return
    setSubcategoryId(subcategories[0].id)
  }, [subcategories, subcategoryId])

  const save = useMutation({
    mutationFn: async () => {
      if (!subcategoryId) throw new Error('Subcategory is required')
      const fd = new FormData()
      fd.append('name', name)
      fd.append('subcategory_id', subcategoryId)
      if (logo) fd.append('logo', logo)
      return editing ? updateResource('stores', id!, fd) : createResource('stores', fd)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['stores'] })
      navigate('/shops')
    },
  })

  return (
    <ResourceForm
      title={editing ? 'Edit shop' : 'Create shop'}
      backTo="/shops"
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
        <label>Category</label>
        <select
          value={categoryId}
          onChange={(e) => {
            setCategoryId(e.target.value)
            setSubcategoryId('')
          }}
          required
        >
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
        <label>Subcategory</label>
        <select value={subcategoryId} onChange={(e) => setSubcategoryId(e.target.value)} required>
          <option value="" disabled>
            {categoryId ? 'Select subcategory…' : 'Pick a category first'}
          </option>
          {subcategories.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Logo</label>
        <input type="file" accept="image/*" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} />
        {data?.logo_url && !logo && (
          <div className="mt-2 flex items-center gap-2">
            <img
              src={data.logo_url}
              alt=""
              className="h-12 w-12 rounded object-contain bg-white/10"
            />
            <span className="muted text-xs">Current logo — choose a file to replace</span>
          </div>
        )}
      </div>
      {save.isError && <p className="text-[var(--danger)] text-sm">Save failed</p>}
    </ResourceForm>
  )
}
