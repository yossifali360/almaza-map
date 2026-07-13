import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../config/axios'
import { optionsResource } from '../api/client'

type Floor = { id: string; name: string; level: number }
type DxfRow = { id: number | string; filename: string; status: string; level?: number }

export function DxfImportListPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['dxf'],
    queryFn: async () => (await api.get('/api/v1/admin/dxf')).data,
  })
  const rows: DxfRow[] = data?.data || []

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-semibold m-0">DXF imports</h1>
        <Link className="btn no-underline" to="/import/dxf/new">
          Upload DXF
        </Link>
      </div>
      <div className="card">
        {isLoading ? (
          <p className="muted">Loading…</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>File</th>
                <th>Status</th>
                <th>Level</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={String(r.id)}>
                  <td>{r.filename}</td>
                  <td>{r.status}</td>
                  <td>{r.level ?? '—'}</td>
                  <td>
                    <Link to={`/import/dxf/${r.id}`}>Open</Link>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={4} className="muted">
                    No imports
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

export function DxfUploadPage() {
  const qc = useQueryClient()
  const { data: floors } = useQuery({
    queryKey: ['floors-options'],
    queryFn: () => optionsResource<Floor>('floors'),
  })
  const [floorId, setFloorId] = useState('')
  const [level, setLevel] = useState('')
  const [file, setFile] = useState<File | null>(null)

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('file')
      const fd = new FormData()
      fd.append('dxf', file)
      if (floorId) fd.append('floor_id', floorId)
      if (level !== '') fd.append('level', level)
      const { data } = await api.post('/api/v1/admin/dxf', fd)
      return data
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['dxf'] })
      window.location.href = `/import/dxf/${data.id}`
    },
  })

  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-semibold mb-4">Upload DXF</h1>
      <form
        className="card"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          upload.mutate()
        }}
      >
        <div className="field">
          <label>DXF file</label>
          <input type="file" accept=".dxf" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </div>
        <div className="field">
          <label>Floor</label>
          <select value={floorId} onChange={(e) => setFloorId(e.target.value)}>
            <option value="">—</option>
            {(floors || []).map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Level</label>
          <input value={level} onChange={(e) => setLevel(e.target.value)} />
        </div>
        <button className="btn" disabled={upload.isPending}>
          Upload & preview
        </button>
      </form>
    </div>
  )
}

export function DxfCommitPage({ id }: { id: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['dxf', id],
    queryFn: async () => (await api.get(`/api/v1/admin/dxf/${id}`)).data,
  })
  const [geoMode, setGeoMode] = useState('blank')
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState('')

  const layers: string[] = data?.import?.preview?.layers || Object.keys(data?.import?.preview?.by_layer || {}) || []

  const commit = useMutation({
    mutationFn: async () => {
      const { data: res } = await api.post(`/api/v1/admin/dxf/${id}/commit`, {
        layer_mapping: mapping,
        geo_mode: geoMode,
        origin_lng: 31.365422,
        origin_lat: 30.081438,
        meters_per_unit: 1,
        rotation_deg: 0,
      })
      return res
    },
    onSuccess: (res) => setMsg(`Committed ${res.created} features`),
    onError: () => setMsg('Commit failed'),
  })

  if (isLoading) return <p className="muted">Loading…</p>

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold">DXF commit — {data?.import?.filename}</h1>
      <p className="muted text-sm">Map layers to feature types, choose georeference mode, then commit.</p>
      <div className="card mt-4">
        <div className="field">
          <label>Geo mode</label>
          <select value={geoMode} onChange={(e) => setGeoMode(e.target.value)}>
            <option value="blank">blank (CAD only)</option>
            <option value="origin_scale">origin_scale</option>
            <option value="anchors">anchors</option>
          </select>
        </div>
        {(layers.length ? layers : ['0']).map((layer) => (
          <div className="field" key={layer}>
            <label>Layer {layer}</label>
            <select
              value={mapping[layer] || 'skip'}
              onChange={(e) => setMapping((m) => ({ ...m, [layer]: e.target.value }))}
            >
              {(data?.feature_types || ['skip', 'shop', 'path-network']).map((t: string) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        ))}
        <button type="button" className="btn" disabled={commit.isPending} onClick={() => commit.mutate()}>
          Commit
        </button>
        {msg && <p className="muted text-sm mt-2">{msg}</p>}
      </div>
    </div>
  )
}
