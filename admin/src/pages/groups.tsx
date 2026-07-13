import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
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

type Group = {
  id: string
  name: string
  slug: string
  sort_order: number
  color: string
  is_elevator?: boolean
  is_stairs?: boolean
  is_escalator?: boolean
}

type LevelChanger = 'elevator' | 'stairs' | 'escalator' | null

function rowsOf<T>(data: unknown): T[] {
  if (!data) return []
  if (Array.isArray(data)) return data as T[]
  return ((data as { data?: T[] }).data) || []
}

function levelChangerLabel(g: Group): string {
  if (g.is_elevator) return 'Elevator'
  if (g.is_stairs) return 'Stairs'
  if (g.is_escalator) return 'Escalator'
  return '—'
}

function flagsFromKind(kind: LevelChanger) {
  return {
    is_elevator: kind === 'elevator',
    is_stairs: kind === 'stairs',
    is_escalator: kind === 'escalator',
  }
}

export function GroupsListPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['groups'], queryFn: () => listResource<Group>('groups') })
  const del = useMutation({
    mutationFn: (id: string) => deleteResource('groups', id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['groups'] }),
  })
  return (
    <ResourceTable
      title="Groups"
      createTo="/groups/new"
      loading={isLoading}
      rows={rowsOf<Group>(data)}
      onDelete={(id) => del.mutate(id)}
      columns={[
        {
          key: 'color',
          header: 'Color',
          render: (r) => (
            <span className="inline-flex items-center gap-2">
              <span
                className="inline-block h-4 w-4 rounded border border-[var(--border)]"
                style={{ background: r.color || '#00C1D5' }}
              />
              <span className="font-mono text-xs">{r.color || '#00C1D5'}</span>
            </span>
          ),
        },
        { key: 'name', header: 'Name', render: (r) => r.name },
        { key: 'slug', header: 'Slug', render: (r) => r.slug },
        { key: 'changer', header: 'Level changer', render: (r) => levelChangerLabel(r) },
        { key: 'sort', header: 'Sort', render: (r) => r.sort_order },
      ]}
    />
  )
}

export function GroupFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const editing = Boolean(id)
  const { data } = useQuery({
    queryKey: ['groups', id],
    queryFn: () => getResource<Group>('groups', id!),
    enabled: editing,
  })
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [sortOrder, setSortOrder] = useState(0)
  const [color, setColor] = useState('#00C1D5')
  const [levelChanger, setLevelChanger] = useState<LevelChanger>(null)

  useEffect(() => {
    if (data) {
      setName(data.name)
      setSlug(data.slug)
      setSortOrder(data.sort_order)
      setColor(data.color || '#00C1D5')
      if (data.is_elevator) setLevelChanger('elevator')
      else if (data.is_stairs) setLevelChanger('stairs')
      else if (data.is_escalator) setLevelChanger('escalator')
      else setLevelChanger(null)
    }
  }, [data])

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name,
        slug: slug || undefined,
        sort_order: sortOrder,
        color,
        ...flagsFromKind(levelChanger),
      }
      return editing ? updateResource('groups', id!, body) : createResource('groups', body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['groups'] })
      navigate('/groups')
    },
  })

  return (
    <ResourceForm
      title={editing ? 'Edit group' : 'Create group'}
      backTo="/groups"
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
        <input value={slug} onChange={(e) => setSlug(e.target.value)} />
      </div>
      <div className="field">
        <label>Color</label>
        <div className="flex items-center gap-3">
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-10 w-14 cursor-pointer rounded border border-[var(--border)] bg-transparent p-1"
          />
          <input
            value={color}
            onChange={(e) => setColor(e.target.value)}
            pattern="^#[0-9A-Fa-f]{6}$"
            placeholder="#00C1D5"
            className="font-mono"
          />
        </div>
      </div>
      <div className="field">
        <label>Level changer</label>
        <p className="muted text-xs m-0 mb-2">
          Stores in this group inherit the flag. Assign an Elevator/Stairs/Escalator store to a unit
          in Map Studio so routing can connect floors.
        </p>
        <div className="flex flex-col gap-1.5 text-sm">
          {(
            [
              { id: 'elevator', label: 'is_elevator — Elevator' },
              { id: 'stairs', label: 'is_stairs — Stairs' },
              { id: 'escalator', label: 'is_escalator — Escalator' },
            ] as const
          ).map((opt) => (
            <label key={opt.id} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={levelChanger === opt.id}
                onChange={(e) => setLevelChanger(e.target.checked ? opt.id : null)}
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="field">
        <label>Sort order</label>
        <input type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} />
      </div>
    </ResourceForm>
  )
}
