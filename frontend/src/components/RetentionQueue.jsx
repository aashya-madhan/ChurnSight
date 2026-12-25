import { useMemo, useState } from 'react'
import RiskBadge from './RiskBadge'
import { EmptyBlock } from './Feedback'
import { formatDateTime } from '../lib/format'
import { matchesQueueFilters, queueRank } from '../lib/assessment'

const RISK_FILTERS = [
  { id: 'all', label: 'All scores' },
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
  { id: 'unassessed', label: 'Unassessed' },
  { id: 'legacy', label: 'Legacy' },
]

const STATUS_FILTERS = [
  { id: 'all', label: 'All statuses' },
  { id: 'eligible', label: 'Eligible' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'none', label: 'No subscription' },
  { id: 'ineligible', label: 'Other status' },
  { id: 'unknown', label: 'Unknown eligibility' },
]

function scoreText(row) {
  if (row.eligibility !== 'eligible') return '\u2014'
  if (!row.assessed) return 'Unassessed'
  if (row.score == null) return 'Unavailable'
  return `${row.score}/100`
}

function factorText(row) {
  if (row.eligibility !== 'eligible') return '\u2014'
  if (!row.assessed) return 'Unassessed'
  if (row.factorState === 'missing') return 'Unavailable'
  if (row.factorState === 'empty' || !row.primaryFactor) return 'None recorded'
  return row.primaryFactor
}

function actionText(row) {
  if (row.eligibility !== 'eligible') return '\u2014'
  if (!row.assessed) return 'Unassessed'
  if (row.actionState === 'missing') return 'Unavailable'
  if (row.actionState === 'empty' || !row.action) return 'None recorded'
  return row.action
}

function identity(row) {
  if (row.identityUnavailable) return `User ${row.id}`
  return row.name || row.username
}

export default function RetentionQueue({ rows }) {
  const [query, setQuery] = useState('')
  const [risk, setRisk] = useState('all')
  const [status, setStatus] = useState('eligible')
  const [sort, setSort] = useState({ key: 'priority', direction: 'asc' })

  function toggleSort(key) {
    setSort((current) => {
      if (current.key !== key) {
        return { key, direction: key === 'name' ? 'asc' : 'desc' }
      }
      return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
    })
  }

  const visible = useMemo(() => {
    const filtered = rows.filter((row) => matchesQueueFilters(row, query, risk, status))

    const direction = sort.direction === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => {
      if (sort.key === 'name') return identity(a).localeCompare(identity(b)) * direction
      if (sort.key === 'score') return ((a.score ?? -1) - (b.score ?? -1)) * direction
      if (sort.key === 'assessed') {
        const aTime = a.assessedAt ? new Date(a.assessedAt).getTime() : 0
        const bTime = b.assessedAt ? new Date(b.assessedAt).getTime() : 0
        return (aTime - bTime) * direction
      }
      const rank = queueRank(a) - queueRank(b)
      if (rank !== 0) return rank
      return (b.score ?? -1) - (a.score ?? -1)
    })
  }, [rows, query, risk, status, sort])

  return (
    <section className="space-y-3">
      <div>
        <h2 className="section-title">Customer retention priority</h2>
        <p className="text-sm text-ink-soft mt-1 max-w-3xl">
          Active customers with high risk appear first. Use the eligibility filter to review other subscription statuses.
        </p>
      </div>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-end">
        <div className="flex-1">
          <label className="label" htmlFor="queue-search">Search customers</label>
          <input
            id="queue-search"
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, username, or email"
          />
        </div>
        <div>
          <label className="label" htmlFor="queue-risk">Risk</label>
          <select id="queue-risk" className="input" value={risk} onChange={(event) => setRisk(event.target.value)}>
            {RISK_FILTERS.map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="queue-status">Subscription eligibility</label>
          <select id="queue-status" className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
            {STATUS_FILTERS.map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyBlock
          title="No customers match these filters"
          detail={rows.length === 0 ? 'Customer records will appear here once available.' : 'Clear the filters to check other customers and subscription statuses.'}
          action={rows.length > 0 && (
            <button type="button" className="btn-secondary" onClick={() => { setQuery(''); setRisk('all'); setStatus('all') }}>
              Clear filters
            </button>
          )}
        />
      ) : (
        <div className="surface table-wrap" tabIndex={0} role="region" aria-label="Retention priority table">
          <table className="data-table min-w-[880px]">
            <thead>
              <tr>
                <th scope="col" aria-sort={sort.key === 'name' ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className="font-medium" onClick={() => toggleSort('name')}>Customer</button>
                </th>
                <th scope="col">Subscription</th>
                <th scope="col" aria-sort={sort.key === 'score' ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className="font-medium" onClick={() => toggleSort('score')}>Heuristic score</button>
                </th>
                <th scope="col">Risk</th>
                <th scope="col">Primary factor</th>
                <th scope="col">Retention action</th>
                <th scope="col" aria-sort={sort.key === 'assessed' ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className="font-medium" onClick={() => toggleSort('assessed')}>Assessed</button>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>
                    <p className="font-medium">{identity(row)}</p>
                    <p className="text-xs text-ink-soft">
                      {row.identityUnavailable ? 'Name unavailable' : row.username}
                      {row.email ? ` · ${row.email}` : ''}
                    </p>
                  </td>
                  <td>
                    <p>{row.eligibilityLabel}</p>
                    {row.plan && <p className="text-xs text-ink-soft capitalize">{row.plan}</p>}
                  </td>
                  <td className="tabular-nums whitespace-nowrap">{scoreText(row)}</td>
                  <td>
                    <div className="flex flex-col items-start gap-1">
                      {row.assessed && row.riskLevel ? (
                        <RiskBadge level={row.riskLevel} />
                      ) : (
                        row.eligibility === 'eligible' ? <RiskBadge level="unassessed" /> : (
                          <span className="text-sm text-ink-soft">
                            {row.eligibility === 'cancelled' ? 'Cancelled' : row.eligibility === 'unknown'
                              ? 'Eligibility unknown' : 'Not applicable \u2014 No active subscription'}
                          </span>
                        )
                      )}
                      {row.legacy && <RiskBadge level="legacy" />}
                    </div>
                  </td>
                  <td className="max-w-[16rem] text-ink-soft">{factorText(row)}</td>
                  <td className="max-w-[18rem] text-ink-soft">{actionText(row)}</td>
                  <td className="whitespace-nowrap text-ink-soft">
                    {row.assessedAt ? formatDateTime(row.assessedAt) : row.assessed ? 'Unavailable' : row.eligibility === 'eligible' ? 'Not assessed' : '\u2014'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-ink-soft">{visible.length} of {rows.length} shown</p>
    </section>
  )
}
