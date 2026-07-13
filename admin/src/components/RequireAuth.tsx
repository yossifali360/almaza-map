import { Navigate, Outlet } from 'react-router-dom'
import { isAuthenticated } from '../config/auth'

export function RequireAuth() {
  if (!isAuthenticated()) {
    return <Navigate to="/login" replace />
  }
  return <Outlet />
}
