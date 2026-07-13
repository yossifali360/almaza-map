import { useMutation, useQuery } from '@tanstack/react-query'
import { FormEvent, useState } from 'react'
import { api } from '../config/axios'
import { optionsResource } from '../api/client'

type Floor = { id: string; name: string; level: number }

export function GeoJsonImportPage() {
  const { data: floors } = useQuery({
    queryKey: ['floors-options'],
    queryFn: () => optionsResource<Floor>('floors'),
  })
  const [floorId, setFloorId] = useState('')
  const [level, setLevel] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState('')

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('file required')
      const fd = new FormData()
      fd.append('file', file)
      if (floorId) fd.append('floor_id', floorId)
      if (level !== '') fd.append('level', level)
      fd.append('upsert', '1')
      const { data } = await api.post('/api/v1/admin/import/geojson', fd)
      return data
    },
    onSuccess: (data) => {
      setResult(JSON.stringify(data.result ?? data, null, 2))
    },
  })

  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-semibold m-0 mb-2">GeoJSON / CSV import</h1>
      <p className="muted text-sm mb-4">Upload FeatureCollection or CSV to create/update features.</p>
      <form
        className="card"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          upload.mutate()
        }}
      >
        <div className="field">
          <label>File</label>
          <input
            type="file"
            accept=".geojson,.json,.csv"
            required
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>
        <div className="field">
          <label>Floor</label>
          <select value={floorId} onChange={(e) => setFloorId(e.target.value)}>
            <option value="">—</option>
            {(floors || []).map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} ({f.level})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Level override</label>
          <input value={level} onChange={(e) => setLevel(e.target.value)} placeholder="optional" />
        </div>
        <button className="btn" type="submit" disabled={upload.isPending}>
          {upload.isPending ? 'Importing…' : 'Import'}
        </button>
        <button
          type="button"
          className="btn secondary ml-2"
          onClick={async () => {
            const res = await api.get('/api/v1/admin/import/geojson/template', { responseType: 'blob' })
            const url = URL.createObjectURL(res.data)
            const a = document.createElement('a')
            a.href = url
            a.download = 'template.geojson'
            a.click()
            URL.revokeObjectURL(url)
          }}
        >
          Download template
        </button>
      </form>
      {result && (
        <pre className="card mt-4 text-xs overflow-auto">{result}</pre>
      )}
      {upload.isError && <p className="text-[var(--danger)]">Import failed</p>}
    </div>
  )
}
