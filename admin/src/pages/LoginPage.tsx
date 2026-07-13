import { FormEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { login } from '../api/client'
import { setAdminToken } from '../config/auth'

export function LoginPage() {
  const navigate = useNavigate()
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const res = await login(token.trim())
      setAdminToken(res.token)
      navigate('/', { replace: true })
    } catch {
      setError('Invalid admin token')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-full flex items-center justify-center p-6">
      <form onSubmit={onSubmit} className="card w-full max-w-md">
        <h1 className="text-2xl font-semibold m-0 mb-2">Admin login</h1>
        <p className="muted text-sm mt-0">Enter ADMIN_TOKEN from backend .env</p>
        <div className="field">
          <label htmlFor="token">Token</label>
          <input
            id="token"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoFocus
            required
          />
        </div>
        {error && <p className="text-[var(--danger)] text-sm">{error}</p>}
        <button className="btn" type="submit" disabled={loading}>
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  )
}
