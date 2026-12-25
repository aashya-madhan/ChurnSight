import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import PasswordField from '../components/PasswordField'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ username: '', password: '' })
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    if (loading) return
    if (!form.username.trim() || !form.password) {
      setError('Enter your username and password.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const account = await login(form.username.trim(), form.password)
      navigate(account.is_admin ? '/admin/analytics' : '/dashboard', { replace: true })
    } catch (err) {
      const status = err.response?.status
      if (!err.response) {
        setError('Cannot reach the server. Start the backend on port 8000 and try again.')
      } else if (status === 401 || status === 400) {
        setError('The username or password was not accepted.')
      } else if (status === 403) {
        setError('This account is not allowed to sign in.')
      } else if (status >= 500) {
        setError('The server could not sign you in. Try again shortly.')
      } else {
        setError('Sign-in failed.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Sign in"
      footer={(
        <>
          No account? <Link to="/register" className="text-plum font-medium">Create one</Link>
        </>
      )}
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label className="label" htmlFor="username">Username</label>
          <input
            id="username"
            className="input"
            autoComplete="username"
            value={form.username}
            onChange={(event) => setForm({ ...form, username: event.target.value })}
          />
        </div>
        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          value={form.password}
          onChange={(event) => setForm({ ...form, password: event.target.value })}
        />
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={loading}>
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthShell>
  )
}

export function AuthShell({ title, footer, children }) {
  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-2">
      <section className="flex flex-col justify-between bg-plum px-6 py-6 text-white sm:px-8 lg:px-12 lg:py-12 xl:px-16">
        <div className="max-w-md">
          <Link to="/" className="text-xl font-semibold tracking-tight hover:underline focus-visible:outline-white">ChurnSight</Link>
          <p className="mt-5 text-lg font-semibold leading-snug sm:text-xl lg:mt-12 lg:text-3xl">
            Subscription retention and engagement analytics
          </p>
          <p className="mt-3 hidden max-w-sm text-sm leading-relaxed text-white/90 lg:block">
            Review activity and subscription records, or use the retention workspace to prioritize eligible customers.
          </p>
        </div>
        <p className="mt-8 hidden max-w-sm text-sm leading-relaxed text-white/80 lg:block">
          Retention assessments explain how manually weighted engagement and subscription signals contribute to the score.
        </p>
      </section>
      <section className="flex items-center justify-center px-5 py-8 sm:px-8 sm:py-12">
        <div className="w-full max-w-md">
          <Link to="/" className="text-link mb-4 inline-block">
            <span aria-hidden="true">← </span>Back to home
          </Link>
          <h1 className="mb-5 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">{title}</h1>
          <div className="auth-form surface p-5 sm:p-7">{children}</div>
          <p className="text-sm text-ink-soft mt-4">{footer}</p>
        </div>
      </section>
    </div>
  )
}
