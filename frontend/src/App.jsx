import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import Home from './pages/Home'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import Engagement from './pages/Engagement'
import Subscription from './pages/Subscription'
import ChurnRisk from './pages/ChurnRisk'
import AdminAnalytics from './pages/admin/AdminAnalytics'
import AdminUsers from './pages/admin/AdminUsers'

function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas" role="status">
        <p className="text-sm text-ink-soft">Loading ChurnSight…</p>
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />
  if (adminOnly && !user.is_admin) return <Navigate to="/dashboard" replace />

  return <Layout>{children}</Layout>
}

function AppRoutes() {
  const { user, loading } = useAuth()
  const workspace = user?.is_admin ? '/admin/analytics' : '/dashboard'

  return (
    <Routes>
      <Route path="/login" element={loading ? null : user ? <Navigate to={workspace} replace /> : <Login />} />
      <Route path="/register" element={loading ? null : user ? <Navigate to={workspace} replace /> : <Register />} />

      <Route
        path="/dashboard"
        element={<ProtectedRoute><Dashboard /></ProtectedRoute>}
      />
      <Route
        path="/engagement"
        element={<ProtectedRoute><Engagement /></ProtectedRoute>}
      />
      <Route
        path="/subscription"
        element={<ProtectedRoute><Subscription /></ProtectedRoute>}
      />
      <Route
        path="/churn"
        element={<ProtectedRoute><ChurnRisk /></ProtectedRoute>}
      />
      <Route
        path="/admin/analytics"
        element={<ProtectedRoute adminOnly><AdminAnalytics /></ProtectedRoute>}
      />
      <Route
        path="/admin/users"
        element={<ProtectedRoute adminOnly><AdminUsers /></ProtectedRoute>}
      />

      <Route path="/" element={<Home />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  )
}
