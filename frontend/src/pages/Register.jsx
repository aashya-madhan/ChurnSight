import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { register } from '../services/api'
import PasswordField from '../components/PasswordField'
import { describeApiError } from '../lib/format'
import { AuthShell } from './Login'

const empty = { email: '', username: '', password: '', full_name: '' }

export default function Register() {
  const navigate = useNavigate()
  const [form, setForm] = useState(empty)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [loading, setLoading] = useState(false)

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function validate() {
    const next = {}
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      next.email = 'Enter an email address with a name and domain.'
    }
    if (!form.email.trim()) next.email = 'Enter an email address.'
    if (form.username.trim().length < 3) next.username = 'Username must be at least 3 characters.'
    if (form.password.length < 6) next.password = 'Password must be at least 6 characters.'
    return next
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (loading) return
    const next = validate()
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setLoading(true)
    setFormError(null)
    try {
      await register({
        email: form.email.trim(),
        username: form.username.trim(),
        password: form.password,
        full_name: form.full_name.trim() || null,
      })
      navigate('/login')
    } catch (err) {
      setFormError(describeApiError(err, 'The account could not be created.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Create an account"
      footer={(
        <>
          Already registered? <Link to="/login" className="text-plum font-medium">Sign in</Link>
        </>
      )}
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label className="label" htmlFor="full_name">Full name</label>
          <input
            id="full_name"
            className="input"
            autoComplete="name"
            value={form.full_name}
            onChange={(event) => update('full_name', event.target.value)}
          />
          <p className="mt-1 text-xs text-ink-soft">Optional.</p>
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            className="input"
            autoComplete="email"
            value={form.email}
            onChange={(event) => update('email', event.target.value)}
            aria-invalid={Boolean(errors.email)}
          />
          {errors.email && <p className="mt-1 text-xs text-danger" role="alert">{errors.email}</p>}
        </div>
        <div>
          <label className="label" htmlFor="username">Username</label>
          <input
            id="username"
            className="input"
            autoComplete="username"
            value={form.username}
            onChange={(event) => update('username', event.target.value)}
            aria-invalid={Boolean(errors.username)}
          />
          {errors.username && <p className="mt-1 text-xs text-danger" role="alert">{errors.username}</p>}
        </div>
        <PasswordField
          id="password"
          label="Password"
          autoComplete="new-password"
          value={form.password}
          onChange={(event) => update('password', event.target.value)}
          error={errors.password}
        />
        {formError && <p className="text-sm text-danger" role="alert">{formError}</p>}
        <button type="submit" className="btn-primary w-full" disabled={loading}>
          {loading ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  )
}
