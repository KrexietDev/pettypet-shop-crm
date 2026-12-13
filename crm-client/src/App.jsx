import '@/index.css'
import { useMemo, useState } from 'react'
import Login from './pages/Login'
import MainDashboard from './pages/MainDashboard'
import { jwtDecode } from 'jwt-decode'

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('token') || '')
  const user = useMemo(() => {
    if (!token) return null
    try {
      return jwtDecode(token)
    } catch {
      localStorage.removeItem('token')
      return null
    }
  }, [token])

  const handleLogin = (newToken, extra) => {
    setToken(newToken)
    localStorage.setItem('token', newToken)
    if (extra?.weakPassword) localStorage.setItem('pp_weak_password', '1')
    else localStorage.removeItem('pp_weak_password')
  }

  const handleLogout = () => {
    setToken('')
    localStorage.removeItem('token')
    localStorage.removeItem('pp_weak_password')
  }

  if (!token || !user) {
    return <Login onLogin={handleLogin} />
  }

  return <MainDashboard token={token} user={user} onLogout={handleLogout} />
}
