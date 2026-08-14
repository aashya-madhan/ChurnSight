import { useEffect, useState } from 'react'
import { mySubscriptions, createSubscription, cancelSubscription } from '../services/api'
import toast from 'react-hot-toast'
import { CreditCard, CheckCircle, XCircle } from 'lucide-react'

const PLANS = [
  { id: 'free',     label: 'Free',     price: 0,     features: ['5 hours/month', 'SD quality', 'Ads'] },
  { id: 'basic',    label: 'Basic',    price: 7.99,  features: ['40 hours/month', 'HD quality', 'No ads'] },
  { id: 'standard', label: 'Standard', price: 13.99, features: ['Unlimited hours', 'Full HD', 'Downloads'] },
  { id: 'premium',  label: 'Premium',  price: 19.99, features: ['Unlimited hours', '4K Ultra HD', '4 screens'] },
]

export default function Subscription() {
  const [subs, setSubs] = useState([])
  const [loading, setLoading] = useState(true)
  const [subscribing, setSubscribing] = useState(null)

  useEffect(() => {
    mySubscriptions()
      .then((res) => setSubs(res.data))
      .catch(() => toast.error('Failed to load subscriptions'))
      .finally(() => setLoading(false))
  }, [])

  const activeSub = subs.find((s) => s.status === 'active')

  async function handleSubscribe(plan) {
    setSubscribing(plan.id)
    try {
      const res = await createSubscription({
        plan: plan.id,
        monthly_price: plan.price,
        auto_renew: true,
      })
      setSubs([res.data, ...subs.filter((s) => s.status !== 'active')])
      toast.success(`Subscribed to ${plan.label}!`)
    } catch (err) {
      toast.error(err.response?.data?.detail ?? 'Subscription failed')
    } finally {
      setSubscribing(null)
    }
  }

  async function handleCancel(subId) {
    if (!window.confirm('Cancel your subscription?')) return
    try {
      const res = await cancelSubscription(subId, 'User requested')
      setSubs(subs.map((s) => (s.id === subId ? res.data : s)))
      toast.success('Subscription cancelled')
    } catch {
      toast.error('Cancel failed')
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500" />
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <CreditCard className="text-brand-500" size={24} />
          Subscription
        </h1>
        <p className="text-gray-400 mt-1">Manage your plan</p>
      </div>

      {/* Active subscription */}
      {activeSub && (
        <div className="card border-brand-600 bg-brand-900/20">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs text-brand-400 uppercase font-semibold tracking-wider">Current Plan</p>
              <p className="text-2xl font-bold text-white capitalize mt-1">{activeSub.plan}</p>
              <p className="text-gray-400 text-sm mt-1">
                ${activeSub.monthly_price.toFixed(2)}/month • Auto-renew:{' '}
                {activeSub.auto_renew ? 'On' : 'Off'}
              </p>
            </div>
            <button
              className="btn-secondary text-sm text-red-400 hover:text-red-300"
              onClick={() => handleCancel(activeSub.id)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Plan cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {PLANS.map((plan) => {
          const isActive = activeSub?.plan === plan.id
          return (
            <div
              key={plan.id}
              className={`card flex flex-col gap-4 transition-all ${
                isActive ? 'border-brand-600 ring-1 ring-brand-500' : ''
              }`}
            >
              <div>
                <p className="font-bold text-white text-lg">{plan.label}</p>
                <p className="text-brand-400 text-2xl font-bold mt-1">
                  {plan.price === 0 ? 'Free' : `$${plan.price.toFixed(2)}`}
                  {plan.price > 0 && <span className="text-sm text-gray-500 font-normal">/mo</span>}
                </p>
              </div>
              <ul className="space-y-2 flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm text-gray-300">
                    <CheckCircle size={14} className="text-green-500 shrink-0" />
                    {f}
                  </li>
                ))}
              </ul>
              {isActive ? (
                <span className="text-center text-sm font-medium text-brand-400">Current plan</span>
              ) : (
                <button
                  className="btn-primary text-sm"
                  disabled={subscribing === plan.id}
                  onClick={() => handleSubscribe(plan)}
                >
                  {subscribing === plan.id ? 'Processing…' : 'Select'}
                </button>
              )}
            </div>
          )
        })}
      </div>

      {/* History */}
      {subs.filter((s) => s.status !== 'active').length > 0 && (
        <div className="card">
          <h2 className="font-semibold text-white mb-4">Past Subscriptions</h2>
          <div className="space-y-3">
            {subs
              .filter((s) => s.status !== 'active')
              .map((s) => (
                <div key={s.id} className="flex items-center justify-between text-sm py-2 border-b border-gray-800 last:border-0">
                  <div>
                    <span className="text-white capitalize">{s.plan}</span>
                    <span className="text-gray-500 ml-3">
                      {new Date(s.start_date).toLocaleDateString()} →{' '}
                      {s.cancelled_at ? new Date(s.cancelled_at).toLocaleDateString() : '—'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-red-400">
                    <XCircle size={14} />
                    <span className="capitalize">{s.status}</span>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  )
}
