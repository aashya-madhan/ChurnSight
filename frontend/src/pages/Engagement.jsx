import { useEffect, useState } from 'react'
import { myEvents, logEvent } from '../services/api'
import toast from 'react-hot-toast'
import { Activity, Plus } from 'lucide-react'

const EVENT_TYPES = ['watch', 'search', 'login', 'skip', 'like', 'pause', 'resume']
const GENRES = ['Action', 'Comedy', 'Drama', 'Thriller', 'Documentary', 'Sci-Fi', 'Horror', 'Romance']
const DEVICES = ['desktop', 'mobile', 'tablet', 'tv']

export default function Engagement() {
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({
    event_type: 'watch',
    content_title: '',
    content_genre: 'Action',
    duration_seconds: '',
    device_type: 'desktop',
  })

  useEffect(() => {
    myEvents({ limit: 50 })
      .then((res) => setEvents(res.data))
      .catch(() => toast.error('Failed to load events'))
      .finally(() => setLoading(false))
  }, [])

  async function handleLog(e) {
    e.preventDefault()
    try {
      const payload = {
        ...form,
        duration_seconds: form.duration_seconds ? parseInt(form.duration_seconds) : null,
        content_id: form.content_title?.toLowerCase().replace(/\s+/g, '-') || null,
      }
      const res = await logEvent(payload)
      setEvents([res.data, ...events])
      toast.success('Event logged')
      setShowForm(false)
      setForm({ event_type: 'watch', content_title: '', content_genre: 'Action', duration_seconds: '', device_type: 'desktop' })
    } catch {
      toast.error('Failed to log event')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Activity className="text-brand-500" size={24} />
            Engagement History
          </h1>
          <p className="text-gray-400 mt-1">Your recent activity on the platform</p>
        </div>
        <button className="btn-primary flex items-center gap-2" onClick={() => setShowForm(!showForm)}>
          <Plus size={16} />
          Log Event
        </button>
      </div>

      {/* Quick log form */}
      {showForm && (
        <div className="card">
          <h2 className="font-semibold text-white mb-4">Log New Event</h2>
          <form onSubmit={handleLog} className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-400 mb-1">Event Type</label>
              <select
                className="input"
                value={form.event_type}
                onChange={(e) => setForm({ ...form, event_type: e.target.value })}
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Device</label>
              <select
                className="input"
                value={form.device_type}
                onChange={(e) => setForm({ ...form, device_type: e.target.value })}
              >
                {DEVICES.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Content Title</label>
              <input
                type="text"
                className="input"
                placeholder="Stranger Things S4"
                value={form.content_title}
                onChange={(e) => setForm({ ...form, content_title: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Genre</label>
              <select
                className="input"
                value={form.content_genre}
                onChange={(e) => setForm({ ...form, content_genre: e.target.value })}
              >
                {GENRES.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Duration (seconds)</label>
              <input
                type="number"
                className="input"
                placeholder="2700"
                min="0"
                value={form.duration_seconds}
                onChange={(e) => setForm({ ...form, duration_seconds: e.target.value })}
              />
            </div>
            <div className="flex items-end">
              <button type="submit" className="btn-primary w-full">Save Event</button>
            </div>
          </form>
        </div>
      )}

      {/* Events table */}
      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500" />
        </div>
      ) : events.length === 0 ? (
        <div className="card text-center py-12 text-gray-500">
          No engagement events yet. Log your first event above.
        </div>
      ) : (
        <div className="card overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead className="bg-gray-800 border-b border-gray-700">
              <tr>
                {['Type', 'Content', 'Genre', 'Duration', 'Device', 'Timestamp'].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {events.map((ev) => (
                <tr key={ev.id} className="hover:bg-gray-800/50 transition-colors">
                  <td className="px-4 py-3">
                    <span className="capitalize text-brand-400 font-medium">{ev.event_type}</span>
                  </td>
                  <td className="px-4 py-3 text-gray-300">{ev.content_title ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-400">{ev.content_genre ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-400">
                    {ev.duration_seconds ? `${Math.floor(ev.duration_seconds / 60)}m` : '—'}
                  </td>
                  <td className="px-4 py-3 text-gray-400 capitalize">{ev.device_type ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs">
                    {new Date(ev.timestamp).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
