export function heuristicScore(probability) {
  if (probability == null || probability === '' || Number.isNaN(Number(probability))) return null
  return Math.round(Number(probability) * 100)
}

export function contributionPoints(contribution) {
  if (contribution == null || contribution === '' || Number.isNaN(Number(contribution))) return null
  const points = Math.round(Number(contribution) * 100)
  return `${points > 0 ? '+' : ''}${points}`
}

export function assessmentTimestamp(prediction) {
  if (!prediction) return null
  return prediction.assessed_at || prediction.predicted_at || null
}

export function isLegacyAssessment(prediction) {
  return Boolean(prediction) && prediction.scoring_method == null
}

export function primaryRiskFactor(factors) {
  if (!Array.isArray(factors)) return { state: 'missing', factor: null }
  const usable = factors.filter((item) => item && typeof item === 'object')
  if (usable.length === 0) return { state: 'empty', factor: null }
  const [factor] = [...usable].sort(
    (a, b) => Number(b.contribution ?? -Infinity) - Number(a.contribution ?? -Infinity),
  )
  return { state: 'ok', factor }
}

export function recommendationState(list) {
  if (!Array.isArray(list)) return { state: 'missing', items: [] }
  const items = list.filter((item) => typeof item === 'string' && item.trim())
  if (items.length === 0) return { state: 'empty', items: [] }
  return { state: 'ok', items }
}

const CUSTOMER_GUIDANCE = {
  inactivity_recency: 'Explore something to watch when you return.',
  low_engagement_30d: 'Browse titles in a genre you enjoy.',
  free_plan: 'Compare plans if you want different features.',
  low_watch_time: 'Try a shorter title if you are short on time.',
}

export function customerGuidance(factors) {
  const keys = new Set((factors || []).map((factor) => factor?.factor))
  if (keys.has('low_engagement_30d')) keys.delete('inactivity_recency')
  return [...keys].map((key) => CUSTOMER_GUIDANCE[key]).filter(Boolean)
}

export function assessmentStatus(live, prediction, isAdmin) {
  if (isAdmin) return 'Not applicable to administrator accounts'
  if (live?.key === 'cancelled' || (!live && prediction?.is_cancelled)) return 'Cancelled'
  if ((live && live.key !== 'eligible') || prediction?.assessment_eligible === false || prediction?.has_subscription === false) {
    return 'Not applicable — No active subscription'
  }
  if (!live && prediction?.assessment_eligible !== true) return 'Eligibility not confirmed'
  return null
}

export function riskFactorDescription(factor) {
  if (factor?.factor === 'inactivity_recency' && factor.description === 'Last active 999 days ago (> 30 days).') {
    return 'No previous activity recorded'
  }
  return factor?.description || null
}

export function eligibilityFromSubscriptions(subscriptions, loaded) {
  if (!loaded) {
    return {
      key: 'unknown',
      label: 'Unknown eligibility',
      plan: null,
      status: null,
      subscription: null,
    }
  }

  const list = Array.isArray(subscriptions) ? subscriptions : []
  const ordered = [...list].sort((a, b) =>
    String(b.created_at || '').localeCompare(String(a.created_at || '')) || b.id - a.id,
  )
  const current = ordered.find((sub) => sub.status === 'active')
  if (current) {
    return {
      key: 'eligible',
      label: 'Active',
      plan: current.plan ?? null,
      status: current.status,
      subscription: current,
    }
  }

  const latest = ordered[0]
  if (!latest) {
    return { key: 'none', label: 'No subscription', plan: null, status: null, subscription: null }
  }
  if (latest.status === 'cancelled') {
    return {
      key: 'cancelled',
      label: 'Cancelled',
      plan: latest.plan ?? null,
      status: latest.status,
      subscription: latest,
    }
  }

  return {
    key: 'ineligible',
    label: latest.status || 'Not active',
    plan: latest.plan ?? null,
    status: latest.status ?? null,
    subscription: latest,
  }
}

export function currentSubscription(subscriptions) {
  return eligibilityFromSubscriptions(subscriptions, true).subscription
}

export function queueRank(row) {
  const rank = ['high', 'medium', 'low'].indexOf(row.riskLevel)
  return rank === -1 ? 3 : rank
}

export function matchesQueueFilters(row, query, risk, status) {
  if (status !== 'all' && row.eligibility !== status) return false
  if (risk === 'unassessed' && (row.eligibility !== 'eligible' || row.assessed)) return false
  if (risk === 'legacy' && !row.legacy) return false
  if (['high', 'medium', 'low'].includes(risk) && row.riskLevel !== risk) return false
  return [row.name, row.username, row.email, 'User ' + row.id]
    .filter(Boolean).join(' ').toLowerCase().includes(query.trim().toLowerCase())
}

function factorText(factors) {
  const result = primaryRiskFactor(factors)
  if (result.state !== 'ok') return { text: null, state: result.state }
  const text = riskFactorDescription(result.factor)
  return { text, state: text ? 'ok' : 'empty' }
}

export function buildQueueRows({ users, predictions, subscriptions, usersLoaded, subsLoaded }) {
  const predictionByUser = new Map((predictions || []).map((item) => [item.user_id, item]))
  const subsByUser = new Map()
  ;(subscriptions || []).forEach((sub) => {
    const existing = subsByUser.get(sub.user_id) || []
    existing.push(sub)
    subsByUser.set(sub.user_id, existing)
  })

  const rows = []
  const seen = new Set()

  const push = (user, storedPrediction) => {
    const userId = user?.id ?? storedPrediction?.user_id
    if (userId == null || seen.has(userId)) return
    seen.add(userId)
    if (user?.is_admin) return
    const eligibility = user?.is_active === false
      ? { key: 'ineligible', label: 'Inactive account', plan: null }
      : eligibilityFromSubscriptions(subsByUser.get(userId), subsLoaded)
    const prediction = eligibility.key === 'eligible' && storedPrediction?.assessment_eligible !== false
      ? storedPrediction
      : null
    const factor = factorText(prediction?.risk_factors)
    const action = recommendationState(prediction?.retention_recommendations)

    rows.push({
      id: userId,
      name: user?.full_name || null,
      username: user?.username || null,
      email: user?.email || null,
      identityUnavailable: !user?.username,
      eligibility: eligibility.key,
      eligibilityLabel: eligibility.label,
      plan: eligibility.plan,
      riskLevel: prediction?.risk_level || null,
      legacy: isLegacyAssessment(prediction),
      assessed: Boolean(prediction),
      score: prediction ? heuristicScore(prediction.churn_probability) : null,
      primaryFactor: factor.text,
      factorState: prediction ? factor.state : 'unassessed',
      action: action.state === 'ok' ? action.items[0] : null,
      actionState: prediction ? action.state : 'unassessed',
      assessedAt: assessmentTimestamp(prediction),
    })
  }

  if (usersLoaded) {
    ;(users || []).forEach((user) => push(user, predictionByUser.get(user.id)))
  }
  ;(predictions || []).forEach((prediction) => {
    if (!seen.has(prediction.user_id)) push(null, prediction)
  })

  return rows
}
