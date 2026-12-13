import axios from 'axios'

export const api = axios.create({
  baseURL: '/api'
})

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status
    const url = String(error.config?.url || '')
    if (status === 401 && !url.includes('login.php') && localStorage.getItem('token')) {
      localStorage.removeItem('token')
      window.location.reload()
    }
    return Promise.reject(error)
  }
)

export const authHeaders = (token) => ({
  headers: {
    Authorization: `Bearer ${token}`
  }
})

export const asArray = (value) => Array.isArray(value) ? value : []
