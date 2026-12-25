import { useEffect, useMemo, useState } from 'react'
import {
  Bar, BarChart, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  allPredictions, churnOverview, genreEngagement, listAllSubscriptions, listUsers, planDistribution, predictAll,
} from '../../services/api'
import PageHeader from '../../components/PageHeader'
import MetricStrip from '../../components/MetricStrip'
import RetentionQueue from '../../components/RetentionQueue'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../../components/Feedback'
import { collectPages, describeApiError, formatDate, formatSharePercent, genreWatchChart } from '../../lib/format'
import { buildQueueRows } from '../../lib/assessment'

const PLAN_COLORS = ['#49375F', '#8061A2', '#B1846C', '#1F6B45', '#62596E']
const tooltipStyle = {
  background: '#FFFFFF',
  border: '1px solid #E1DCE8',
  borderRadius: 6,
  fontSize: 12,
  color: '#292331',
}

const emptySection = { status: 'loading', data: null, error: null, capped: false }

function countOrUnavailable(value) {
  if (value == null || Number.isNaN(Number(value))) return 'Unavailable'
  return Number(value).toLocaleString()
}

export default function AdminAnalytics() {
  const [sections, setSections] = useState({
    overview: { ...emptySection },
    predictions: { ...emptySection },
    genres: { ...emptySection },
    plans: { ...emptySection },
    users: { ...emptySection },
    subs: { ...emptySection },
  })
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState(null)

  useEffect(() => {
    loadAll()
  }, [])

  function apply(key, result) {
    setSections((current) => ({ ...current, [key]: result }))
  }

  async function loadSection(key, loader) {
    apply(key, { status: 'loading', data: null, error: null, capped: false })
    try {
      const data = await loader()
      apply(key, { status: 'ready', data: data.rows ?? data, error: null, capped: Boolean(data.capped) })
    } catch (err) {
      apply(key, { status: 'error', data: null, error: describeApiError(err), capped: false })
    }
  }

  function loadAll() {
    setRefreshError(null)
    loadSection('overview', async () => (await churnOverview()).data)
    loadSection('predictions', async () => (await allPredictions()).data)
    loadSection('genres', async () => (await genreEngagement()).data)
    loadSection('plans', async () => (await planDistribution()).data)
    loadSection('users', () => collectPages((skip, limit) => listUsers(skip, limit), 100))
    loadSection('subs', () => collectPages((skip, limit) => listAllSubscriptions(null, skip, limit), 100))
  }

  async function handleRefreshAssessments() {
    if (refreshing) return
    setRefreshing(true)
    setRefreshError(null)
    try {
      await predictAll()
      loadAll()
    } catch (err) {
      setRefreshError(describeApiError(err, 'Assessments could not be refreshed.'))
    } finally {
      setRefreshing(false)
    }
  }

  const overview = sections.overview.data
  const share = overview
    ? formatSharePercent(overview.cancellation_share_percent ?? overview.churn_rate_percent)
    : null

  const rows = useMemo(() => buildQueueRows({
    users: sections.users.data || [],
    predictions: sections.predictions.data || [],
    subscriptions: sections.subs.data || [],
    usersLoaded: sections.users.status === 'ready',
    subsLoaded: sections.subs.status === 'ready' && !sections.subs.capped,
  }), [sections.users, sections.predictions, sections.subs])

  const loading = Object.values(sections).every((section) => section.status === 'loading')

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Retention workspace"
        title="Who needs attention"
        description="Active subscription records, cancellation share, and the customers whose current subscription makes them eligible for a retention review."
        actions={(
          <button
            type="button"
            className="btn-primary"
            onClick={handleRefreshAssessments}
            disabled={refreshing}
          >
            {refreshing ? 'Refreshing assessments…' : 'Refresh assessments'}
          </button>
        )}
      />

      {refreshError && <ErrorBlock message={refreshError} />}

      {loading ? (
        <LoadingBlock label="Loading retention overview" />
      ) : (
        <>
          {sections.overview.status === 'loading' && <LoadingBlock label="Loading retention metrics" />}
          {sections.overview.status === 'error' && (
            <ErrorBlock message={sections.overview.error} onRetry={() => loadSection('overview', async () => (await churnOverview()).data)} />
          )}
          {overview && (
            <>
              <MetricStrip
                items={[
                  {
                    label: 'Active subscriptions',
                    value: countOrUnavailable(overview.active_subscriptions),
                  },
                  {
                    label: 'Cancellation share',
                    value: share ?? 'Unavailable',
                  },
                  {
                    label: 'High-risk customers',
                    value: countOrUnavailable(overview.high_risk_users),
                  },
                  {
                    label: 'Unassessed customers',
                    value: countOrUnavailable(overview.unassessed_users),
                  },
                ]}
              />
              <p className="text-xs text-ink-soft">
                {countOrUnavailable(overview.total_users)} registered customers
                {' · '}
                {countOrUnavailable(overview.cancelled_subscriptions)} cancelled subscription records
                {' · '}
                Medium risk {countOrUnavailable(overview.medium_risk_users)}
                {' · '}
                Low risk {countOrUnavailable(overview.low_risk_users)}
              </p>
              <RiskDistribution overview={overview} />
            </>
          )}

          <section className="space-y-3">
            {sections.predictions.status === 'error' && (
              <ErrorBlock message={sections.predictions.error} onRetry={() => loadSection('predictions', async () => (await allPredictions()).data)} />
            )}
            {sections.users.status === 'error' && (
              <ErrorBlock
                message={`Customer names could not be loaded. ${sections.users.error}`}
                onRetry={() => loadSection('users', () => collectPages((skip, limit) => listUsers(skip, limit), 100))}
              />
            )}
            {sections.subs.status === 'error' && (
              <ErrorBlock
                message={`Current subscriptions could not be loaded, so eligibility is unknown. ${sections.subs.error}`}
                onRetry={() => loadSection('subs', () => collectPages((skip, limit) => listAllSubscriptions(null, skip, limit), 100))}
              />
            )}
            {(sections.users.capped || sections.subs.capped) && (
              <p className="text-sm text-warn">
                The list stopped at the page limit. Some customers or subscriptions may be missing.
              </p>
            )}
            {sections.predictions.status === 'loading' || sections.users.status === 'loading' ? (
              <LoadingBlock label="Loading the retention queue" />
            ) : (
              <RetentionQueue rows={rows} />
            )}
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <GenrePanel
              section={sections.genres}
              onRetry={() => loadSection('genres', async () => (await genreEngagement()).data)}
            />
            <PlanPanel
              section={sections.plans}
              onRetry={() => loadSection('plans', async () => (await planDistribution()).data)}
            />
          </div>

          <details className="workspace-panel">
            <summary className="cursor-pointer font-semibold text-ink">Methodology and metric definitions</summary>
            <dl className="mt-3 space-y-3 text-sm text-ink-soft">
              <div><dt className="font-medium text-ink">Active subscriptions</dt><dd>Customer subscription records with active status.</dd></div>
              <div><dt className="font-medium text-ink">Cancellation share</dt><dd>Cancelled customer records divided by active plus cancelled customer records, as a percentage. This is a snapshot of subscription records.</dd></div>
              <div><dt className="font-medium text-ink">Risk distribution</dt><dd>One entry per active customer account with an active subscription. Each share uses all eligible customers, including those awaiting a current assessment.</dd></div>
              <div><dt className="font-medium text-ink">Scoring</dt><dd>Rules weigh recent activity, event frequency, watch time, and plan type. Scores span 0 to 100. High starts at 60 and medium at 30. These thresholds are manually chosen.</dd></div>
              <div><dt className="font-medium text-ink">Genre and plan charts</dt><dd>Genre watch time sums watch events. The table also counts every event type per genre. Plan shares use active customer subscription records.</dd></div>
            </dl>
          </details>

          {sections.users.status === 'ready' && sections.subs.status === 'ready' && (
            <CancellationHistory users={sections.users.data} subscriptions={sections.subs.data} />
          )}
        </>
      )}
    </div>
  )
}

function RiskDistribution({ overview }) {
  const categories = [
    { key: 'high', label: 'High', count: overview.high_risk_users, swatch: 'bg-danger' },
    { key: 'medium', label: 'Medium', count: overview.medium_risk_users, swatch: 'bg-clay' },
    { key: 'low', label: 'Low', count: overview.low_risk_users, swatch: 'bg-ok' },
    { key: 'unassessed', label: 'Unassessed', count: overview.unassessed_users, swatch: 'bg-line' },
  ]
  const numeric = categories.filter((item) => item.count != null && !Number.isNaN(Number(item.count)))
  const total = numeric.reduce((sum, item) => sum + Number(item.count), 0)

  return (
    <section className="workspace-panel space-y-4">
      <div>
        <h2 className="section-title">Risk distribution</h2>
        <p className="text-sm text-ink-soft mt-1">
          Customer counts and shares for eligible accounts.
        </p>
      </div>
      {total === 0 ? (
        <p className="text-sm text-ink">No eligible customers are in this distribution.</p>
      ) : (
        <div className="flex h-3 overflow-hidden rounded-sm border border-line" role="img" aria-label="Risk distribution of eligible customers">
          {numeric.map((item) => (
            Number(item.count) > 0 ? (
              <div
                key={item.key}
                className={item.swatch}
                style={{ width: `${(Number(item.count) / total) * 100}%` }}
              />
            ) : null
          ))}
        </div>
      )}
      <ul className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {categories.map((item) => {
          const missing = item.count == null || Number.isNaN(Number(item.count))
          const percent = !missing && total > 0 ? `${((Number(item.count) / total) * 100).toFixed(1)}%` : null
          return (
            <li key={item.key} className="text-sm">
              <p className="flex items-center gap-2 text-ink">
                <span className={`inline-block h-2.5 w-2.5 rounded-sm ${item.swatch}`} aria-hidden="true" />
                {item.label}
              </p>
              <p className="text-ink-soft tabular-nums">
                {missing ? 'Unavailable' : `${Number(item.count).toLocaleString()} customers`}
                {percent ? ` · ${percent}` : ''}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function GenrePanel({ section, onRetry }) {
  if (section.status === 'loading') return <LoadingBlock label="Loading genre engagement" />
  if (section.status === 'error') return <ErrorBlock message={section.error} onRetry={onRetry} />
  const genres = Array.isArray(section.data) ? section.data : []
  if (genres.length === 0) {
    return <EmptyBlock title="No genre engagement yet" detail="Watch time appears after events include a genre." />
  }

  const { data: chartData, unit } = genreWatchChart(genres)

  return (
    <section className="workspace-panel space-y-3">
      <div>
        <h2 className="section-title">Genre engagement</h2>
        <p className="text-sm text-ink-soft mt-1">
          Watch time ({unit})
        </p>
      </div>
      <div className="h-56" role="img" aria-label="Watch time by genre. Exact values are in the table.">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <XAxis dataKey="genre" tick={{ fill: '#62596E', fontSize: 11 }} interval={0} angle={-25} height={48} textAnchor="end" />
            <YAxis tick={{ fill: '#62596E', fontSize: 11 }} width={36} />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(value) => [`${Number(value).toLocaleString(undefined, { maximumFractionDigits: 4 })} ${unit}`, 'Watch time']}
            />
            <Bar dataKey="watch" fill="#49375F" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="table-wrap">
        <table className="data-table min-w-[420px]">
          <thead>
            <tr>
              <th scope="col">Genre</th>
              <th scope="col">Watch time (seconds)</th>
              <th scope="col">Events, all types</th>
            </tr>
          </thead>
          <tbody>
            {genres.map((genre) => (
              <tr key={genre.genre}>
                <td>{genre.genre}</td>
                <td>{countOrUnavailable(genre.total_watch_time_seconds)}</td>
                <td>{genre.event_count == null ? 'Unavailable' : genre.event_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function PlanPanel({ section, onRetry }) {
  if (section.status === 'loading') return <LoadingBlock label="Loading plan distribution" />
  if (section.status === 'error') return <ErrorBlock message={section.error} onRetry={onRetry} />
  const plans = Array.isArray(section.data) ? section.data : []
  if (plans.length === 0) {
    return <EmptyBlock title="No active subscriptions" detail="Plan distribution uses active subscription records only." />
  }

  return (
    <section className="workspace-panel space-y-3">
      <div>
        <h2 className="section-title">Subscription plans</h2>
        <p className="text-sm text-ink-soft mt-1">Active customer subscriptions (records).</p>
      </div>
      <div className="h-56" role="img" aria-label="Active subscriptions by plan. Counts are in the table.">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={plans} dataKey="count" nameKey="plan" cx="50%" cy="50%" outerRadius={78}>
              {plans.map((plan, index) => (
                <Cell key={plan.plan} fill={PLAN_COLORS[index % PLAN_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip contentStyle={tooltipStyle} formatter={(value) => [value, "Active subscriptions"]} />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="table-wrap">
        <table className="data-table min-w-[360px]">
          <thead>
            <tr>
              <th scope="col">Plan</th>
              <th scope="col">Active records</th>
              <th scope="col">Share of active records</th>
            </tr>
          </thead>
          <tbody>
            {plans.map((plan) => (
              <tr key={plan.plan}>
                <td className="capitalize">{plan.plan}</td>
                <td>{plan.count}</td>
                <td>{plan.percentage == null ? 'Unavailable' : `${plan.percentage}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function CancellationHistory({ users, subscriptions }) {
  const customers = new Map(users.filter((user) => !user.is_admin).map((user) => [user.id, user]))
  const records = subscriptions.filter((sub) => sub.status === 'cancelled' && customers.has(sub.user_id))
  return (
    <details className="workspace-panel">
      <summary className="cursor-pointer font-semibold text-ink">Cancellation history ({records.length})</summary>
      {records.length === 0 ? (
        <p className="mt-3 text-sm text-ink-soft">No customer cancellations found.</p>
      ) : (
        <div className="table-wrap mt-3" tabIndex={0} role="region" aria-label="Cancellation history table">
          <table className="data-table min-w-[480px]">
            <thead><tr>
              <th scope="col">Customer</th><th scope="col">Plan</th>
              <th scope="col">Cancelled</th><th scope="col">Reason</th>
            </tr></thead>
            <tbody>
              {records.map((sub) => (
                <tr key={sub.id}>
                  <td>{customers.get(sub.user_id).username}</td>
                  <td className="capitalize">{sub.plan}</td>
                  <td>{formatDate(sub.cancelled_at) ?? 'Unavailable'}</td>
                  <td className="break-words max-w-xs">{sub.cancellation_reason || 'None recorded'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  )
}
