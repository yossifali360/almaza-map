import { Link } from 'react-router-dom'
import { ReactNode } from 'react'

type Col<T> = { key: string; header: string; render: (row: T) => ReactNode }

export function ResourceTable<T extends { id: string }>({
  title,
  createTo,
  columns,
  rows,
  onDelete,
  loading,
}: {
  title: string
  createTo: string
  columns: Col<T>[]
  rows: T[]
  onDelete?: (id: string) => void
  loading?: boolean
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-semibold m-0">{title}</h1>
        <Link className="btn no-underline" to={createTo}>
          Create
        </Link>
      </div>
      <div className="card overflow-x-auto">
        {loading ? (
          <p className="muted">Loading…</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key}>{c.header}</th>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  {columns.map((c) => (
                    <td key={c.key}>{c.render(row)}</td>
                  ))}
                  <td className="whitespace-nowrap">
                    <Link to={`/${createTo.split('/').filter(Boolean)[0]}/${encodeURIComponent(row.id)}/edit`}>
                      Edit
                    </Link>
                    {onDelete && (
                      <>
                        {' · '}
                        <button
                          type="button"
                          className="text-[var(--danger)] bg-transparent border-0 cursor-pointer p-0"
                          onClick={() => {
                            if (confirm('Delete this item?')) onDelete(row.id)
                          }}
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={columns.length + 1} className="muted">
                    No rows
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
