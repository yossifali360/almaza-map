import { FormEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function ResourceForm({
  title,
  backTo,
  onSubmit,
  saving,
  children,
}: {
  title: string
  backTo: string
  onSubmit: (e: FormEvent) => void
  saving?: boolean
  children: ReactNode
}) {
  return (
    <div className="max-w-xl">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-semibold m-0">{title}</h1>
        <Link className="muted" to={backTo}>
          ← Back
        </Link>
      </div>
      <form className="card" onSubmit={onSubmit}>
        {children}
        <button className="btn" type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </form>
    </div>
  )
}
