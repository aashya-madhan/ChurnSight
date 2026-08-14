import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { register } from '../services/api'
import toast from 'react-hot-toast'
import { TrendingDown } from 'lucide-react'

export default function Register() {
  const navigate = useNavigate()
  const [form, setForm] = useState({
    email: '', username: '', password: '', full_name: '',
  })
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    try {
      await register(form)
      toast.success('Account created! Please sign in.')
      navigate('/login')
    } catch (err) {
      toast.error(err.response?.data?.detail ?? 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  const field = (key, label, type = 'text', placeholder = '') => (
    <div>
      <label className="block text-sm text-gray-400 mb-1" htmlFor={key}>
        {label}
      </label>
      <input
        id={key}
        type={type}
        className="input"
        placeholder={placeholder}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        required={key !== 'full_name'}
        autoComplete={type === 'password' ? 'new-password' : key}
      />
    </div>
  )

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-950 px-4">
      <div className="w-full max-w-sm">
        <div className="flex items-center justify-center gap-2 mb-8">
          <TrendingDown className="text-brand-500" size={32} />
          <h1 className="text-3xl font-bold text-white">ChurnSight</h1>
        </div>

        <div className="card">
          <h2 className="text-lg font-semibold text-white mb-6">Create an account</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            {field('full_name', 'Full name (optional)', 'text', 'Jane Doe')}
            {field('email', 'Email', 'email', 'jane@example.com')}
            {field('username', 'Username', 'text', 'jane_doe')}
            {field('password', 'Password', 'password', '••••••••')}
            <button type="submit" className="btn-primary w-full" disabled={loading}>
              {loading ? 'Creating account…' : 'Create account'}
            </button>
          </form>
          <p className="text-sm text-gray-500 text-center mt-4">
            Already have an account?{' '}
            <Link to="/login" className="text-brand-500 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
