import { useEffect, useRef, useState } from 'react'
import { myEngagementSummary, mySubscriptions, predictMyChurn } from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import RiskBadge from '../components/RiskBadge'
import { ErrorBlock, LoadingBlock } from '../components/Feedback'
import { describeApiError, formatDateTime, formatDuration } from '../lib/format'
import {
  assessmentStatus,
  assessmentTimestamp,
  contributionPoints,
  customerGuidance,
  eligibilityFromSubscriptions,
  heuristicScore,
  isLegacyAssessment,
  riskFactorDescription,
} from '../lib/assessment'

export default function ChurnRisk() {
  const { user } = useAuth()
  const pending = useRef(false)
  const [running, setRunning] = useState(false)
  const [started, setStarted] = useState(false)
  const [prediction, setPrediction] = useState(null)
  const [predictionError, setPredictionError] = useState(null)
  const [summary, setSummary] = useState(null)
  const [summaryError, setSummaryError] = useState(null)
  const [subscriptions, setSubscriptions] = useState(null)
  const [subscriptionError, setSubscriptionError] = useState(null)

  useEffect(() => {
    runAssessment()
  }, [])

  async function runAssessment() {
    if (pending.current) return
    pending.current = true
    setRunning(true)
    const [pred, eng, subs] = await Promise.allSettled([
      predictMyChurn(),
      myEngagementSummary(),
      mySubscriptions(),
    ])

    if (pred.status === 'fulfilled') {
      setPrediction(pred.value.data)
      setPredictionError(null)
    } else {
      setPredictionError(describeApiError(pred.reason, 'The assessment could not be updated.'))
    }
    if (eng.status === 'fulfilled') {
      setSummary(eng.value.data)
      setSummaryError(null)
    } else {
      setSummaryError(describeApiError(eng.reason, 'Engagement details could not be loaded.'))
    }
    if (subs.status === 'fulfilled') {
      setSubscriptions(subs.value.data)
      setSubscriptionError(null)
    } else {
      setSubscriptionError(describeApiError(subs.reason, 'Subscription status could not be loaded.'))
    }

    pending.current = false
    setRunning(false)
    setStarted(true)
  }

  const score = heuristicScore(prediction?.churn_probability)
  const live = subscriptions ? eligibilityFromSubscriptions(subscriptions, true) : null
  const status = assessmentStatus(subscriptionError ? null : live, predictionError ? null : prediction, user?.is_admin)
  const showScore = Boolean(prediction) && !predictionError && !status
  const legacy = isLegacyAssessment(prediction)
  const factors = Array.isArray(prediction?.risk_factors) ? prediction.risk_factors : null
  const guidance = customerGuidance(factors)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Your assessment"
        title="Retention assessment"
        description="This assessment uses manually weighted engagement and subscription signals. It is not a calibrated machine-learning prediction."
        actions={(
          <button type="button" className="btn-primary" onClick={runAssessment} disabled={running || user?.is_admin}>
            {running ? 'Updating assessment…' : 'Update assessment'}
          </button>
        )}
      />

      {!started ? (
        <LoadingBlock label="Preparing your assessment" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-3 space-y-4">
            {predictionError && !prediction && (
              <ErrorBlock message={predictionError} onRetry={runAssessment} />
            )}
            {predictionError && prediction && <ErrorBlock message={predictionError} onRetry={runAssessment} />}
            {subscriptionError && (
              <ErrorBlock message={`${subscriptionError} Eligibility may be incomplete.`} />
            )}
            {status && <p className="workspace-panel text-sm font-medium text-ink">{status}</p>}
            {showScore && (
              <>
                <ScorePanel prediction={prediction} score={score} live={live} legacy={legacy} />
                <FactorList factors={factors} legacy={legacy} />
                <Guidance items={guidance} />
              </>
            )}
          </div>
          <aside className="lg:col-span-2 space-y-4">
            <section className="workspace-panel space-y-3">
              <h2 className="section-title">Engagement used as context</h2>
              {summaryError && <ErrorBlock message={summaryError} />}
              {!summary && !summaryError && <p className="text-sm text-ink-soft">Engagement was not returned.</p>}
              {summary && <SignalList summary={summary} />}
            </section>
          </aside>
        </div>
      )}
    </div>
  )
}

function ScorePanel({ prediction, score, live, legacy }) {
  const when = formatDateTime(assessmentTimestamp(prediction))
  return (
    <section className="workspace-panel space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-ink-soft">Heuristic risk score</p>
          <p className="text-3xl font-semibold tabular-nums text-ink">
            {score == null ? 'Unavailable' : `${score}/100`}
          </p>
        </div>
        <RiskBadge level={prediction.risk_level} />
      </div>
      {score != null && (
        <div
          className="h-1.5 bg-canvas border border-line"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={score}
          aria-label="Heuristic risk score out of 100"
        >
          <div className="h-full bg-plum" style={{ width: `${Math.min(100, Math.max(0, score))}%` }} />
        </div>
      )}
      <p className="text-xs text-ink-soft">
        Assessed {when ?? 'at an unknown time'}.
        {prediction.assessed_at ? '' : ' Timestamp falls back to the original prediction time.'}
      </p>
      {legacy && (
        <p className="text-sm text-ink-soft">
          This is a legacy record. The score and risk level were stored before factor-level detail was kept.
        </p>
      )}
      {live?.key === 'eligible' && (
        <p className="text-sm text-ink">
          Current subscription: <span className="capitalize">{live.label}{live.plan ? ` · ${live.plan}` : ''}</span>
        </p>
      )}
    </section>
  )
}

function FactorList({ factors, legacy }) {
  return (
    <section className="workspace-panel space-y-3">
      <h2 className="section-title">Score factors</h2>
      {factors == null && (
        <p className="text-sm text-ink-soft">
          {legacy
            ? 'Factor detail is not available for this legacy record.'
            : 'Factor detail was not included in the response.'}
        </p>
      )}
      {factors && factors.length === 0 && (
        <p className="text-sm text-ink-soft">No contributing factors were stored.</p>
      )}
      {factors && factors.length > 0 && (
        <ul className="divide-y divide-line">
          {factors.map((factor) => {
            const points = contributionPoints(factor?.contribution)
            return (
              <li key={`${factor?.factor}-${factor?.description}`} className="py-3 flex gap-3 justify-between">
                <div>
                  <p className="text-sm text-ink">{riskFactorDescription(factor) || 'Description unavailable'}</p>
                </div>
                <p className="text-sm font-medium tabular-nums text-ink whitespace-nowrap">
                  {points == null ? 'Unavailable' : `${points} points`}
                </p>
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-xs text-ink-soft">
        Points are the contribution multiplied by 100. They are not a percentage of total risk. The final score is bounded between 0 and 100, so the points may not add up to the displayed score.
      </p>
    </section>
  )
}

function Guidance({ items }) {
  if (items.length === 0) return null
  return (
    <section className="workspace-panel space-y-3">
      <h2 className="section-title">What you can do</h2>
      <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
        {items.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </section>
  )
}

function SignalList({ summary }) {
  const rows = [
    ['Watch time', formatDuration(summary.total_watch_time_seconds) ?? 'Unavailable'],
    ['Events', summary.total_events == null ? 'Unavailable' : String(summary.total_events)],
    ['Unique content', summary.unique_content_count == null ? 'Unavailable' : String(summary.unique_content_count)],
    ['Favourite genre', summary.favorite_genre || 'None recorded'],
    ['Most used device', summary.most_used_device || 'None recorded'],
    ['Average event duration', formatDuration(summary.avg_session_duration_seconds) ?? 'Unavailable'],
    ['Last activity', summary.last_active ? formatDateTime(summary.last_active) : 'No previous activity recorded'],
  ]
  return (
    <dl className="space-y-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 text-sm">
          <dt className="text-ink-soft">{label}</dt>
          <dd className="text-ink text-right capitalize">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
