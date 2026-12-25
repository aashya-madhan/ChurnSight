import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { logEvent, myEngagementSummary, myEvents } from '../services/api'
import PageHeader from '../components/PageHeader'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/Feedback'
import { describeApiError, formatDateTime, formatDuration } from '../lib/format'

const EVENT_TYPES = [
  { id: 'watch', label: 'Watch' },
  { id: 'search', label: 'Search' },
  { id: 'login', label: 'Sign-in' },
  { id: 'skip', label: 'Skip' },
  { id: 'like', label: 'Like' },
  { id: 'pause', label: 'Pause' },
  { id: 'resume', label: 'Resume' },
]
const GENRES = ['Action', 'Comedy', 'Drama', 'Thriller', 'Documentary', 'Sci-Fi', 'Horror', 'Romance']
const DEVICES = ['desktop', 'mobile', 'tablet', 'tv']

const emptyForm = {
  event_type: 'watch',
  content_title: '',
  content_genre: 'Action',
  duration_seconds: '',
  device_type: 'desktop',
}

function eventLabel(type) {
  return EVENT_TYPES.find((item) => item.id === type)?.label || type || 'Unknown event'
}

export default function Engagement() {
  const [events, setEvents] = useState([])
  const [eventsState, setEventsState] = useState('loading')
  const [eventsError, setEventsError] = useState(null)
  const [summary, setSummary] = useState(null)
  const [summaryError, setSummaryError] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    loadEvents()
    loadSummary()
  }, [])

  function loadEvents() {
    setEventsState('loading')
    setEventsError(null)
    myEvents({ limit: 50 })
      .then((res) => {
        setEvents(Array.isArray(res.data) ? res.data : [])
        setEventsState('ready')
      })
      .catch((err) => {
        setEventsError(describeApiError(err, 'Activity could not be loaded.'))
        setEventsState('error')
      })
  }

  function loadSummary() {
    setSummaryError(null)
    myEngagementSummary()
      .then((res) => setSummary(res.data))
      .catch((err) => setSummaryError(describeApiError(err, 'The engagement summary could not be loaded.')))
  }

  async function handleLog(event) {
    event.preventDefault()
    if (saving) return
    const durationText = form.duration_seconds.trim()
    if (durationText && (!/^\d+$/.test(durationText) || Number(durationText) < 0)) {
      setFormError('Duration must be a whole number of seconds, or left blank.')
      return
    }
    setFormError(null)
    setSaving(true)
    try {
      const payload = {
        event_type: form.event_type,
        content_title: form.content_title.trim() || null,
        content_genre: form.content_genre || null,
        device_type: form.device_type || null,
        duration_seconds: durationText ? Number(durationText) : null,
        content_id: form.content_title.trim()
          ? form.content_title.trim().toLowerCase().replace(/\s+/g, '-')
          : null,
      }
      const res = await logEvent(payload)
      setEvents((current) => [res.data, ...current])
      setShowForm(false)
      setForm(emptyForm)
      loadSummary()
    } catch (err) {
      setFormError(describeApiError(err, 'The event could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  const mix = useMemo(() => {
    const counts = new Map()
    events.forEach((item) => {
      const key = item.event_type || 'unknown'
      counts.set(key, (counts.get(key) || 0) + 1)
    })
    return [...counts.entries()].map(([type, count]) => ({ type: eventLabel(type), count }))
  }, [events])

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Activity"
        title="Engagement log"
        description="Events you have recorded, with watch duration only where an event includes one."
        actions={(
          <button type="button" className="btn-primary" onClick={() => setShowForm((open) => !open)} aria-expanded={showForm} aria-controls={showForm ? 'log-event' : undefined}>
            {showForm ? 'Close form' : 'Log event'}
          </button>
        )}
      />

      {summaryError && <ErrorBlock message={summaryError} onRetry={loadSummary} />}
      {summary && (
        <dl className="surface grid grid-cols-2 md:grid-cols-4">
          {[
            ['Watch time', formatDuration(summary.total_watch_time_seconds) ?? 'Unavailable'],
            ['Events', summary.total_events == null ? 'Unavailable' : String(summary.total_events)],
            ['Unique content', summary.unique_content_count == null ? 'Unavailable' : String(summary.unique_content_count)],
            ['Average event duration', formatDuration(summary.avg_session_duration_seconds) ?? 'Unavailable'],
          ].map(([label, value], index) => (
            <div key={label} className={`px-4 py-3 ${index % 2 === 1 ? 'border-l border-line' : ''} ${index >= 2 ? 'border-t border-line md:border-t-0 md:border-l md:border-line' : ''}`}>
              <dt className="text-xs text-ink-soft">{label}</dt>
              <dd className="mt-1 text-sm font-medium text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {showForm && (
        <form id="log-event" className="workspace-panel space-y-4" onSubmit={handleLog}>
          <h2 className="section-title">Log an event</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="event-type">Event type</label>
              <select id="event-type" className="input" value={form.event_type} onChange={(event) => setForm({ ...form, event_type: event.target.value })}>
                {EVENT_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="device">Device</label>
              <select id="device" className="input" value={form.device_type} onChange={(event) => setForm({ ...form, device_type: event.target.value })}>
                {DEVICES.map((device) => <option key={device} value={device}>{device}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="title">Content title</label>
              <input id="title" className="input" value={form.content_title} onChange={(event) => setForm({ ...form, content_title: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="genre">Genre</label>
              <select id="genre" className="input" value={form.content_genre} onChange={(event) => setForm({ ...form, content_genre: event.target.value })}>
                {GENRES.map((genre) => <option key={genre} value={genre}>{genre}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="duration">Duration in seconds</label>
              <input
                id="duration"
                className="input"
                inputMode="numeric"
                value={form.duration_seconds}
                onChange={(event) => setForm({ ...form, duration_seconds: event.target.value })}
                aria-describedby="duration-hint"
              />
              <p id="duration-hint" className="mt-1 text-xs text-ink-soft">Optional. Leave blank when the event has no duration.</p>
            </div>
          </div>
          {formError && <p className="text-sm text-danger" role="alert">{formError}</p>}
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving event…' : 'Save event'}
          </button>
        </form>
      )}

      {eventsState === 'ready' && mix.length > 0 && (
        <section className="workspace-panel space-y-2">
          <h2 className="section-title">Events on this page</h2>
          <p className="text-sm text-ink-soft">Counts use the events loaded below, up to the latest 50. This is not a historical trend.</p>
          <div className="h-48" role="img" aria-label="Count of loaded events by type. The table lists each event.">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={mix}>
                <XAxis dataKey="type" tick={{ fill: '#62596E', fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#62596E', fontSize: 11 }} width={32} />
                <Tooltip contentStyle={{ background: '#fff', border: '1px solid #E1DCE8', borderRadius: 6, fontSize: 12 }} />
                <Bar dataKey="count" fill="#8061A2" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {eventsState === 'loading' && <LoadingBlock label="Loading activity" />}
      {eventsState === 'error' && <ErrorBlock message={eventsError} onRetry={loadEvents} />}
      {eventsState === 'ready' && events.length === 0 && (
        <EmptyBlock
          title="No events yet"
          detail="Start with a watch or search. You can add the title, genre, and duration if available."
          action={!showForm && (
            <button type="button" className="btn-secondary" onClick={() => setShowForm(true)}>Log your first event</button>
          )}
        />
      )}
      {eventsState === 'ready' && events.length > 0 && (
        <div className="surface table-wrap">
          <table className="data-table min-w-[640px]">
            <thead>
              <tr>
                <th scope="col">Event</th>
                <th scope="col">Content</th>
                <th scope="col">Genre</th>
                <th scope="col">Watch duration</th>
                <th scope="col">Device</th>
                <th scope="col">When</th>
              </tr>
            </thead>
            <tbody>
              {events.map((item) => (
                <tr key={item.id}>
                  <td>{eventLabel(item.event_type)}</td>
                  <td>{item.content_title || 'None recorded'}</td>
                  <td>{item.content_genre || 'None recorded'}</td>
                  <td>{item.duration_seconds == null ? 'None recorded' : (formatDuration(item.duration_seconds) ?? 'Unavailable')}</td>
                  <td className="capitalize">{item.device_type || 'None recorded'}</td>
                  <td className="whitespace-nowrap">{formatDateTime(item.timestamp) ?? 'Unavailable'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
