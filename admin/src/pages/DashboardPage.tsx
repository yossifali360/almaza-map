import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchDashboard, seedMap } from '../api/client'

export function DashboardPage() {
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: fetchDashboard,
  })
  const seed = useMutation({
    mutationFn: seedMap,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dashboard'] }),
  })

  if (isLoading) return <p className="muted">Loading…</p>
  if (error) return <p className="text-[var(--danger)]">Failed to load dashboard</p>

  const cards = [
    ['Places', data?.places],
    ['Floors', data?.floors],
    ['Amenities', data?.amenities],
    ['Groups', data?.groups],
    ['Stores', data?.stores],
    ['Features', data?.features],
    ['DXF imports', data?.imports],
  ] as const

  return (
    <div>
      <div className="flex items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold m-0">Dashboard</h1>
          <p className="muted text-sm mt-1 mb-0">Mall map content overview</p>
        </div>
        <button type="button" className="btn secondary" disabled={seed.isPending} onClick={() => seed.mutate()}>
          {seed.isPending ? 'Seeding…' : 'Seed from static'}
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {cards.map(([label, value]) => (
          <div key={label} className="card">
            <div className="muted text-sm">{label}</div>
            <div className="text-3xl font-semibold mt-1">{value ?? 0}</div>
          </div>
        ))}
      </div>
      {seed.isSuccess && <p className="muted text-sm mt-4">Seed finished.</p>}
    </div>
  )
}
