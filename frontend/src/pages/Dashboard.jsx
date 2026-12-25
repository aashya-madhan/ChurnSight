import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { myEngagementSummary, mySubscriptions, predictMyChurn } from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import RiskBadge from '../components/RiskBadge'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/Feedback'
import { describeApiError, displayValue, formatDate, formatDateTime, formatDuration, formatMoney } from '../lib/format'
import { assessmentStatus, eligibilityFromSubscriptions, heuristicScore, isLegacyAssessment } from '../lib/assessment'

const idle = { status: 'idle', data: null, error: null }

export default function Dashboard() {
  const { user } = useAuth()
  const [engagement, setEngagement] = useState(idle)
  const [assessment, setAssessment] = useState(idle)
  const [subscription, setSubscription] = useState(idle)

  useEffect(() => {
    loadEngagement()
    loadAssessment()
    loadSubscription()
  }, [])

  function loadEngagement() {
    setEngagement({ status: 'loading', data: null, error: null })
    myEngagementSummary()
      .then((res) => setEngagement({ status: 'ready', data: res.data, error: null }))
      .catch((err) => setEngagement({ status: 'error', data: null, error: describeApiError(err) }))
  }

  function loadAssessment() {
    setAssessment({ status: 'loading', data: null, error: null })
    predictMyChurn()
      .then((res) => setAssessment({ status: 'ready', data: res.data, error: null }))
      .catch((err) => setAssessment({ status: 'error', data: null, error: describeApiError(err) }))
  }

  function loadSubscription() {
    setSubscription({ status: 'loading', data: null, error: null })
    mySubscriptions()
      .then((res) => setSubscription({ status: 'ready', data: res.data, error: null }))
      .catch((err) => setSubscription({ status: 'error', data: null, error: describeApiError(err) }))
  }

  const name = user?.full_name || user?.username || 'there'

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Your account"
        title={`Hello, ${name}`}
        description="Your subscription, recorded activity, and latest retention assessment."
        actions={(
          <button type="button" className="btn-secondary" onClick={() => { loadEngagement(); loadAssessment(); loadSubscription() }}>
            {[assessment, engagement, subscription].some(({ status }) => status === 'error') ? 'Retry all' : 'Refresh overview'}
          </button>
        )}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5 lg:gap-6">
        <section className="lg:col-span-3 workspace-panel space-y-3">
          <div className="flex items-start justify-between gap-3">
            <h2 className="section-title">Subscription</h2>
            <Link to="/subscription" className="text-link">Manage plan</Link>
          </div>
          <SubscriptionBody section={subscription} onRetry={loadSubscription} />
        </section>

        <section className="lg:col-span-2 workspace-panel space-y-3">
          <div className="flex items-start justify-between gap-3">
            <h2 className="section-title">Assessment</h2>
            <Link to="/churn" className="text-link">View detail</Link>
          </div>
          <AssessmentBody
            isAdmin={user?.is_admin}
            section={assessment}
            subscription={subscription}
            onRetry={loadAssessment}
          />
        </section>
      </div>

      <section className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="section-title">Engagement</h2>
            <p className="text-sm text-ink-soft">Totals from your recorded events. Average duration is calculated per event.</p>
          </div>
          <Link to="/engagement" className="text-link shrink-0">Activity log</Link>
        </div>
        <EngagementBody section={engagement} onRetry={loadEngagement} />
      </section>
    </div>
  )
}

function SubscriptionBody({ section, onRetry }) {
  if (section.status === 'loading' || section.status === 'idle') return <LoadingBlock label="Loading subscription" />
  if (section.status === 'error') return <ErrorBlock message={section.error} onRetry={onRetry} />
  const eligibility = eligibilityFromSubscriptions(section.data, true)
  const sub = eligibility.subscription
  if (!sub) {
    return (
      <div className="border-t border-line pt-3">
        <p className="text-sm font-medium text-ink">No subscription yet</p>
        <p className="mt-1 text-sm leading-relaxed text-ink-soft">Choose a plan to start a subscription and become eligible for a retention assessment. Plans are recorded here without payment.</p>
        <Link to="/subscription" className="text-link mt-3 inline-block">Browse plans</Link>
      </div>
    )
  }
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      <div>
        <dt className="text-ink-soft">Status</dt>
        <dd className="font-medium capitalize">{eligibility.label}</dd>
      </div>
      <div>
        <dt className="text-ink-soft">Plan</dt>
        <dd className="font-medium capitalize">{sub.plan || 'Unavailable'}</dd>
      </div>
      <div>
        <dt className="text-ink-soft">Price</dt>
        <dd>{formatMoney(sub.monthly_price) ? `${formatMoney(sub.monthly_price)} / month` : 'Unavailable'}</dd>
      </div>
      <div>
        <dt className="text-ink-soft">Auto-renew</dt>
        <dd>{sub.auto_renew == null ? 'Unavailable' : sub.auto_renew ? 'On' : 'Off'}</dd>
      </div>
      <div>
        <dt className="text-ink-soft">Started</dt>
        <dd>{formatDate(sub.start_date) ?? 'Unavailable'}</dd>
      </div>
      <div>
        <dt className="text-ink-soft">{sub.cancelled_at ? 'Cancelled' : 'End date'}</dt>
        <dd>{formatDate(sub.cancelled_at || sub.end_date) ?? 'Not set'}</dd>
      </div>
    </dl>
  )
}

function AssessmentBody({ section, subscription, onRetry, isAdmin }) {
  const live = subscription.status === 'ready' ? eligibilityFromSubscriptions(subscription.data, true) : null
  const prediction = section.data
  const status = assessmentStatus(live, prediction, isAdmin)
  if (status && status !== 'Eligibility not confirmed') return <p className="text-sm text-ink">{status}</p>
  if (section.status === 'loading' || section.status === 'idle') return <LoadingBlock label="Loading assessment" />
  if (section.status === 'error') return <ErrorBlock message={section.error} onRetry={onRetry} />
  if (!prediction || status) return <p className="text-sm text-ink">{status || 'No assessment was returned.'}</p>

  const score = heuristicScore(prediction.churn_probability)
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <p className="text-3xl font-semibold tracking-tight tabular-nums text-plum">
          {score == null ? 'Unavailable' : `${score}/100`}
        </p>
        <RiskBadge level={prediction.risk_level} />
      </div>
      <p className="text-xs text-ink-soft">Heuristic risk score, not a probability of cancellation.</p>
      {isLegacyAssessment(prediction) && (
        <p className="text-xs text-ink-soft">Legacy record: factor detail was not stored.</p>
      )}
      <p className="text-xs text-ink-soft">
        Assessed {formatDateTime(prediction.assessed_at || prediction.predicted_at) ?? 'at an unknown time'}
      </p>
    </div>
  )
}

function EngagementBody({ section, onRetry }) {
  if (section.status === 'loading' || section.status === 'idle') return <LoadingBlock label="Loading engagement" />
  if (section.status === 'error') return <ErrorBlock message={section.error} onRetry={onRetry} />
  const summary = section.data
  if (!summary) return <p className="text-sm text-ink">No engagement summary was returned.</p>

  if (summary.total_events === 0) {
    return (
      <EmptyBlock
        title="No activity recorded yet"
        detail="Log a watch or search to start seeing your engagement history here."
        action={<Link to="/engagement" className="btn-secondary">Go to activity log</Link>}
      />
    )
  }

  const items = [
    ['Watch time', formatDuration(summary.total_watch_time_seconds) ?? 'Unavailable'],
    ['Events', displayValue(summary.total_events)],
    ['Unique content', displayValue(summary.unique_content_count)],
    ['Favourite genre', summary.favorite_genre || 'None recorded'],
    ['Most used device', summary.most_used_device ? summary.most_used_device : 'None recorded'],
    ['Average event duration', formatDuration(summary.avg_session_duration_seconds) ?? 'Unavailable'],
    ['Last activity', summary.last_active ? formatDateTime(summary.last_active) : 'No previous activity recorded'],
  ]

  return (
    <dl className="surface grid grid-cols-2 md:grid-cols-4">
      {items.map(([label, value], index) => (
        <div key={label} className={`min-w-0 px-4 py-4 ${index > 0 ? 'border-line border-t md:border-t-0' : ''} ${index % 2 === 1 ? 'border-l' : 'md:border-l'} ${index === 0 ? 'md:border-l-0' : ''}`}>
          <dt className="text-xs text-ink-soft">{label}</dt>
          <dd className="mt-1 break-words text-base font-semibold text-ink capitalize">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
