export function describeApiError(err, fallback = 'The request could not be completed.') {
  if (!err || !err.response) {
    return 'Network error. The server could not be reached.'
  }

  const status = err.response.status
  const detail = err.response.data?.detail

  if (status === 401) return 'Sign-in failed or the session is no longer valid.'
  if (status === 403) return 'You do not have access to this information.'
  if (status === 404) return typeof detail === 'string' ? detail : 'The requested record was not found.'
  if (status >= 500) return 'The server returned an error. Try again shortly.'
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail)) {
    const text = detail
      .map((item) => item?.msg || item?.message)
      .filter(Boolean)
      .join(' ')
    if (text) return text
  }
  return fallback
}

export function formatDateTime(value) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export function formatDate(value) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString(undefined, { dateStyle: 'medium' })
}

export function formatDuration(seconds) {
  if (seconds == null || seconds === '' || Number.isNaN(Number(seconds))) return null
  const total = Math.max(0, Math.round(Number(seconds)))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h`
  if (minutes > 0) return `${minutes}m`
  return `${total}s`
}

export function formatMoney(value) {
  if (value == null || value === '' || Number.isNaN(Number(value))) return null
  return `$${Number(value).toFixed(2)}`
}

export function formatSharePercent(value) {
  if (value == null || value === '' || Number.isNaN(Number(value))) return null
  const number = Number(value)
  const text = Number.isInteger(number) ? String(number) : number.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
  return `${text}%`
}

export function displayValue(value, fallback = 'Unavailable') {
  if (value == null || value === '') return fallback
  return String(value)
}

export function capitalize(value) {
  if (!value) return ''
  return String(value).charAt(0).toUpperCase() + String(value).slice(1)
}

export async function collectPages(getPage, pageSize = 100, maxRows = 2000) {
  const rows = []
  for (let skip = 0; skip < maxRows; skip += pageSize) {
    const res = await getPage(skip, pageSize)
    const batch = Array.isArray(res.data) ? res.data : []
    rows.push(...batch)
    if (batch.length < pageSize) return { rows, capped: false }
  }
  return { rows, capped: true }
}

export function genreWatchChart(genres) {
  const seconds = genres.map((genre) => Number(genre.total_watch_time_seconds) || 0)
  const inMinutes = Math.max(...seconds) < 3600
  const divisor = inMinutes ? 60 : 3600
  return {
    unit: inMinutes ? 'minutes' : 'hours',
    data: genres.map((genre, index) => ({
      genre: genre.genre,
      watch: seconds[index] / divisor,
    })),
  }
}
