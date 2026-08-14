import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
})

// Attach JWT token on every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Redirect to login on 401
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('access_token')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

export default api

// ── Auth ──────────────────────────────────────────────────────────────────────
export const login = (username, password) => {
  const form = new URLSearchParams()
  form.append('username', username)
  form.append('password', password)
  return api.post('/auth/login', form, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  })
}

export const register = (data) => api.post('/auth/register', data)

// ── Users ─────────────────────────────────────────────────────────────────────
export const getMe = () => api.get('/users/me')
export const updateMe = (data) => api.put('/users/me', data)
export const listUsers = (skip = 0, limit = 50) =>
  api.get(`/users/?skip=${skip}&limit=${limit}`)

// ── Subscriptions ─────────────────────────────────────────────────────────────
export const createSubscription = (data) => api.post('/subscriptions/', data)
export const mySubscriptions = () => api.get('/subscriptions/me')
export const cancelSubscription = (id, reason = '') =>
  api.delete(`/subscriptions/${id}/cancel?reason=${encodeURIComponent(reason)}`)
export const listAllSubscriptions = (status = null) =>
  api.get('/subscriptions/', { params: status ? { status_filter: status } : {} })

// ── Engagement ────────────────────────────────────────────────────────────────
export const logEvent = (data) => api.post('/engagement/', data)
export const logEventsBatch = (events) => api.post('/engagement/batch', events)
export const myEvents = (params = {}) => api.get('/engagement/me', { params })

// ── Analytics ─────────────────────────────────────────────────────────────────
export const myEngagementSummary = () => api.get('/analytics/engagement/me')
export const predictMyChurn = () => api.post('/analytics/churn/predict/me')
export const churnOverview = () => api.get('/analytics/churn/overview')
export const allPredictions = () => api.get('/analytics/churn/all-predictions')
export const predictAll = () => api.post('/analytics/churn/predict-all')
export const genreEngagement = () => api.get('/analytics/genres')
export const planDistribution = () => api.get('/analytics/plans')
