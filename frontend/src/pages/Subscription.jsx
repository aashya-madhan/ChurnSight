import { useEffect, useState } from 'react'
import { cancelSubscription, createSubscription, mySubscriptions } from '../services/api'
import PageHeader from '../components/PageHeader'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/Feedback'
import { capitalize, describeApiError, formatDate, formatMoney } from '../lib/format'

const PLANS = [
  { id: 'free', label: 'Free', price: 0, features: ['5 hours/month', 'SD quality', 'Ads'] },
  { id: 'basic', label: 'Basic', price: 7.99, features: ['40 hours/month', 'HD quality', 'No ads'] },
  { id: 'standard', label: 'Standard', price: 13.99, features: ['Unlimited hours', 'Full HD', 'Downloads'] },
  { id: 'premium', label: 'Premium', price: 19.99, features: ['Unlimited hours', '4K Ultra HD', '4 screens'] },
]

export default function Subscription() {
  const [subs, setSubs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [subscribing, setSubscribing] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [confirming, setConfirming] = useState(null)
  const [reason, setReason] = useState('')
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => {
    load()
  }, [])

  useEffect(() => {
    if (!confirming) return undefined
    function onKey(event) {
      if (event.key === 'Escape' && !cancelling) setConfirming(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirming, cancelling])

  function load() {
    setLoading(true)
    setError(null)
    mySubscriptions()
      .then((res) => setSubs(Array.isArray(res.data) ? res.data : []))
      .catch((err) => setError(describeApiError(err, 'Subscriptions could not be loaded.')))
      .finally(() => setLoading(false))
  }

  const current = subs.find((sub) => sub.status === 'active')
    || subs.find((sub) => sub.status === 'trial')
    || null

  async function handleSubscribe(plan) {
    if (subscribing) return
    setSubscribing(plan.id)
    setActionError(null)
    try {
      await createSubscription({
        plan: plan.id,
        monthly_price: plan.price,
        auto_renew: true,
      })
      load()
    } catch (err) {
      setActionError(describeApiError(err, 'The plan could not be saved.'))
    } finally {
      setSubscribing(null)
    }
  }

  async function handleCancel() {
    if (!confirming || cancelling) return
    setCancelling(true)
    setActionError(null)
    try {
      const res = await cancelSubscription(confirming.id, reason.trim())
      setSubs((existing) => existing.map((sub) => (sub.id === confirming.id ? res.data : sub)))
      setConfirming(null)
      setReason('')
    } catch (err) {
      setActionError(describeApiError(err, 'The subscription could not be cancelled.'))
    } finally {
      setCancelling(false)
    }
  }

  const history = subs.filter((sub) => sub.id !== current?.id)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Billing record"
        title="Subscription"
        description="Plan, price, and dates stored for this account. Choosing a plan records it here. This workspace does not process a payment."
      />

      {actionError && <ErrorBlock message={actionError} />}
      {loading && <LoadingBlock label="Loading subscriptions" />}
      {error && <ErrorBlock message={error} onRetry={load} />}

      {!loading && !error && (
        <>
          <section className="workspace-panel space-y-3">
            <h2 className="section-title">Current subscription</h2>
            {!current && (
              <p className="text-sm text-ink">No active or trial subscription is on record. Choose a plan below to get started.</p>
            )}
            {current && (
              <>
                <dl className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                  <div>
                    <dt className="text-ink-soft">Status</dt>
                    <dd className="font-medium capitalize">{current.status}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-soft">Plan</dt>
                    <dd className="font-medium capitalize">{current.plan}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-soft">Price</dt>
                    <dd>{formatMoney(current.monthly_price) ? `${formatMoney(current.monthly_price)} / month` : 'Unavailable'}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-soft">Started</dt>
                    <dd>{formatDate(current.start_date) ?? 'Unavailable'}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-soft">Renews automatically</dt>
                    <dd>{current.auto_renew == null ? 'Unavailable' : current.auto_renew ? 'Yes' : 'No'}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-soft">Trial end</dt>
                    <dd>{formatDate(current.trial_end_date) ?? 'Not set'}</dd>
                  </div>
                </dl>
                <button type="button" className="btn-danger" onClick={() => { setReason(''); setConfirming(current) }}>
                  Cancel subscription
                </button>
              </>
            )}
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="section-title">Plans</h2>
              {current && (
                <p className="text-sm text-ink-soft mt-1">
                  Selecting a different plan cancels the current active subscription in this workspace, then stores the new one.
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {PLANS.map((plan) => {
                const selected = current?.plan === plan.id && (current.status === 'active' || current.status === 'trial')
                return (
                  <article key={plan.id} className={`workspace-panel flex flex-col gap-3 ${selected ? 'border-plum' : ''}`}>
                    <div>
                      <h3 className="font-semibold text-ink">{plan.label}</h3>
                      <p className="mt-2 text-2xl font-semibold tracking-tight text-plum">
                        {plan.price === 0 ? 'Free' : formatMoney(plan.price)}
                        {plan.price > 0 && <span className="text-xs font-normal text-ink-soft"> / month</span>}
                      </p>
                    </div>
                    <ul className="text-sm text-ink-soft space-y-1 flex-1">
                      {plan.features.map((feature) => <li key={feature}>{feature}</li>)}
                    </ul>
                    {selected ? (
                      <p className="text-sm font-medium text-plum">Current plan</p>
                    ) : (
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={Boolean(subscribing)}
                        onClick={() => handleSubscribe(plan)}
                      >
                        {subscribing === plan.id ? 'Saving plan…' : current ? `Switch to ${plan.label}` : `Start ${plan.label}`}
                      </button>
                    )}
                  </article>
                )
              })}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="section-title">History</h2>
            {history.length === 0 ? (
              <EmptyBlock title="No earlier subscriptions" detail="Cancelled and previous plans will be listed here." />
            ) : (
              <div className="surface table-wrap">
                <table className="data-table min-w-[640px]">
                  <thead>
                    <tr>
                      <th scope="col">Plan</th>
                      <th scope="col">Status</th>
                      <th scope="col">Started</th>
                      <th scope="col">Ended</th>
                      <th scope="col">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((sub) => (
                      <tr key={sub.id}>
                        <td className="capitalize">{sub.plan}</td>
                        <td>{capitalize(sub.status)}</td>
                        <td>{formatDate(sub.start_date) ?? 'Unavailable'}</td>
                        <td>{formatDate(sub.cancelled_at || sub.end_date) ?? 'Not set'}</td>
                        <td>{sub.cancellation_reason || 'None recorded'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {confirming && (
        <div className="fixed inset-0 z-30 bg-ink/40 flex items-end sm:items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-title"
            className="surface w-full max-w-md p-4 space-y-3"
          >
            <h2 id="cancel-title" className="section-title">Cancel this subscription?</h2>
            <p className="text-sm text-ink-soft">
              This marks the {confirming.plan} plan as cancelled. The change is stored immediately and is not a payment refund, because no payment is processed here.
            </p>
            <div>
              <label className="label" htmlFor="cancel-reason">Reason, optional</label>
              <input
                id="cancel-reason"
                className="input"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setConfirming(null)} disabled={cancelling}>
                Keep subscription
              </button>
              <button type="button" className="btn-danger" onClick={handleCancel} disabled={cancelling}>
                {cancelling ? 'Cancelling…' : 'Cancel subscription'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
