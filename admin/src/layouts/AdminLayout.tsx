import { NavLink, Outlet } from 'react-router-dom'
import { clearAdminToken } from '../config/auth'

const links = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/amenities', label: 'Amenities' },
  { to: '/floors', label: 'Floors' },
  { to: '/groups', label: 'Groups' },
  { to: '/stores', label: 'Stores' },
  { to: '/features', label: 'Features' },
  { to: '/studio', label: 'Map Studio' },
  { to: '/import/geojson', label: 'GeoJSON Import' },
  { to: '/import/dxf', label: 'DXF Import' },
]

export function AdminLayout() {
  return (
    <div className="min-h-full grid grid-cols-[220px_1fr]">
      <aside className="border-r border-[var(--border)] bg-[var(--panel)] p-4 flex flex-col gap-4">
        <div>
          <div className="text-lg font-semibold tracking-tight">Almaza Admin</div>
          <div className="muted text-xs mt-1">Map control panel</div>
        </div>
        <nav className="flex flex-col gap-1">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm no-underline ${
                  isActive ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : 'text-[var(--text)] hover:bg-white/5'
                }`
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
        <button
          type="button"
          className="btn secondary mt-auto"
          onClick={() => {
            clearAdminToken()
            window.location.href = '/login'
          }}
        >
          Log out
        </button>
      </aside>
      <main className="p-6 overflow-auto">
        <Outlet />
      </main>
    </div>
  )
}
