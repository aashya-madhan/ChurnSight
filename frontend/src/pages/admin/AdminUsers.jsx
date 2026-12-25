import { useEffect, useMemo, useState } from 'react'
import { listUsers } from '../../services/api'
import PageHeader from '../../components/PageHeader'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../../components/Feedback'
import { collectPages, describeApiError, formatDate } from '../../lib/format'

export default function AdminUsers() {
  const [users, setUsers] = useState([])
  const [capped, setCapped] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('all')

  useEffect(() => {
    load()
  }, [])

  function load() {
    setLoading(true)
    setError(null)
    collectPages((skip, limit) => listUsers(skip, limit), 100)
      .then((result) => {
        setUsers(result.rows)
        setCapped(result.capped)
      })
      .catch((err) => setError(describeApiError(err, 'Accounts could not be loaded.')))
      .finally(() => setLoading(false))
  }

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return users.filter((user) => {
      if (role === 'admin' && !user.is_admin) return false
      if (role === 'customer' && user.is_admin) return false
      if (!needle) return true
      return [user.username, user.email, user.full_name, String(user.id)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle)
    })
  }, [users, query, role])

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Directory"
        title="Registered accounts"
        description="Find customer and administrator accounts by name, email, or role."
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="label" htmlFor="user-search">Search</label>
          <input
            id="user-search"
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, username, or email"
          />
        </div>
        <div>
          <label className="label" htmlFor="user-role">Role</label>
          <select id="user-role" className="input" value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="all">All roles</option>
            <option value="admin">Administrators</option>
            <option value="customer">Customers</option>
          </select>
        </div>
      </div>

      {capped && (
        <p className="text-sm text-warn">The directory stopped at the page limit. Some accounts may be missing.</p>
      )}

      {loading ? (
        <LoadingBlock label="Loading accounts" />
      ) : error ? (
        <ErrorBlock message={error} onRetry={load} />
      ) : visible.length === 0 ? (
        <EmptyBlock
          title={users.length === 0 ? 'No accounts found' : 'No accounts match'}
          detail={users.length === 0 ? 'Reload the directory to check for newly registered accounts.' : 'Clear the search and role filter to see all accounts.'}
          action={users.length === 0 ? (
            <button type="button" className="btn-secondary" onClick={load}>Reload accounts</button>
          ) : (
            <button type="button" className="btn-secondary" onClick={() => { setQuery(''); setRole('all') }}>Clear filters</button>
          )}
        />
      ) : (
        <div className="surface table-wrap" tabIndex={0} role="region" aria-label="Registered accounts table">
          <table className="data-table min-w-[640px]">
            <thead>
              <tr>
                <th scope="col">Account holder</th>
                <th scope="col">Email</th>
                <th scope="col">Role</th>
                <th scope="col">Account</th>
                <th scope="col">Joined</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((user) => (
                <tr key={user.id}>
                  <td>
                    <p className="font-medium">{user.full_name || user.username}</p>
                    <p className="text-xs text-ink-soft">{user.username} · #{user.id}</p>
                  </td>
                  <td>{user.email}</td>
                  <td>{user.is_admin ? 'Administrator' : 'Customer'}</td>
                  <td>{user.is_active ? 'Active' : 'Inactive'}</td>
                  <td className="whitespace-nowrap">{formatDate(user.created_at) ?? 'Unavailable'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && !error && (
        <p className="text-xs text-ink-soft">{visible.length} of {users.length} accounts</p>
      )}
    </div>
  )
}
