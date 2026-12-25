import assert from 'node:assert/strict'
import test from 'node:test'
import { assessmentStatus, buildQueueRows, eligibilityFromSubscriptions, matchesQueueFilters, queueRank } from '../src/lib/assessment.js'
import { genreWatchChart } from '../src/lib/format.js'

test('watch chart keeps fractional minutes and hours', () => {
  assert.deepEqual(genreWatchChart([{ genre: 'Drama', total_watch_time_seconds: 45 }]), {
    unit: 'minutes', data: [{ genre: 'Drama', watch: 0.75 }],
  })
  const chart = genreWatchChart([
    { genre: 'Drama', total_watch_time_seconds: 45 },
    { genre: 'Comedy', total_watch_time_seconds: 4500 },
  ])
  assert.equal(chart.unit, 'hours')
  assert.equal(chart.data[0].watch, 0.0125)
  assert.equal(chart.data[1].watch, 1.25)
})

test('queue search and risk filters screen out administrators and ineligible scores', () => {
  const users = [
    { id: 1, username: 'owner', is_admin: true },
    { id: 2, username: 'demo-active', email: 'active@example.com' },
    { id: 3, username: 'demo-cancelled' },
    { id: 4, username: 'demo-none' },
    { id: 5, username: 'demo-trial' },
    { id: 6, username: 'demo-stale' },
  ]
  const subscriptions = [
    { user_id: 1, status: 'active' }, { user_id: 2, status: 'active' },
    { user_id: 3, status: 'cancelled' }, { user_id: 5, status: 'trial' },
    { user_id: 6, status: 'active' },
  ]
  const predictions = users.map(({ id }) => ({
    user_id: id, risk_level: 'high', churn_probability: 1, assessment_eligible: id !== 6,
  }))
  const input = { users, predictions, subscriptions, usersLoaded: true, subsLoaded: true }
  const rows = buildQueueRows(input)
  assert.deepEqual(rows.map(({ id }) => id), [2, 3, 4, 5, 6])
  const ids = (query, risk, status) => rows.filter((row) => matchesQueueFilters(row, query, risk, status)).map(({ id }) => id)
  assert.deepEqual(ids('  ACTIVE@EXAMPLE.COM ', 'high', 'eligible'), [2])
  assert.deepEqual(ids('', 'high', 'all'), [2])
  assert.deepEqual(ids('demo', 'all', 'cancelled'), [3])
  assert.deepEqual(ids('', 'all', 'none'), [4])
  assert.deepEqual(ids('', 'all', 'ineligible'), [5])
  assert.deepEqual(ids('', 'unassessed', 'eligible'), [6])
  assert.equal(rows.find(({ id }) => id === 3).score, null)
  assert.ok(queueRank(rows[0]) < queueRank(rows[4]))
  assert.ok(buildQueueRows({ ...input, subsLoaded: false }).every((row) => !row.assessed))
})

test('subscriber status supersedes legacy display scores', () => {
  const snapshot = { churn_probability: 1, risk_level: 'high' }
  assert.equal(assessmentStatus(eligibilityFromSubscriptions([], true), snapshot), 'Not applicable \u2014 No active subscription')
  assert.equal(assessmentStatus(eligibilityFromSubscriptions([{ status: 'cancelled' }], true), snapshot), 'Cancelled')
  assert.equal(assessmentStatus(eligibilityFromSubscriptions([{ status: 'active' }, { status: 'cancelled' }], true), snapshot), null)
})
