import { useEffect, useState } from 'react'
import { myEngagementSummary, predictMyChurn, mySubscriptions } from '../services/api'
import { useAuth } from '../context/AuthContext'
import StatCard from '../components/StatCard'
import RiskBadge from '../components/RiskBadge'
import { Activity, Clock, Film, Tv, TrendingDown, CreditCard } from 'lucide-react'
import toast from 'react-hot-toast'

function fmt(seconds) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export default function Dashboard() {
  const { user } = useAuth()
  const [summary, setSummary] = useState(null)
  const [churn, setChurn] = useState(null)
  const [sub, setSub] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.allSettled([
      myEngagementSummary(),
      predictMyChurn(),
      mySubscriptions(),
    ]).then(([engRes, churnRes, subRes]) => {
      if (engRes.status === 'fulfilled') setSummary(engRes.value.data)
      if (churnRes.status === 'fulfilled') setChurn(churnRes.value.data)
      if (subRes.status === 'fulfilled') {
        const active = subRes.value.data.find((s) => s.status === 'active') ?? subRes.value.data[0] ?? null
        setSub(active)
      }
      // Only show error toast if ALL three failed (likely auth/network issue)
      const allFailed = [engRes, churnRes, subRes].every((r) => r.status === 'rejected')
      if (allFailed) toast.error('Failed to load dashboard data — is the backend running?')
    }).finally(() => setLoading(false))
  }, [])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-500" />
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">
          Welcome back, {user?.full_name ?? user?.username} 👋
        </h1>
        <p className="text-gray-400 mt-1">Here's your streaming activity at a glance.</p>
      </div>

      {/* Stat grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Watch Time"
          value={summary ? fmt(summary.total_watch_time_seconds) : '—'}
          subtitle="All time"
          icon={Clock}
          color="indigo"
        />
        <StatCard
          title="Total Events"
          value={summary?.total_events ?? '—'}
          subtitle="Logins, watches, searches…"
          icon={Activity}
          color="blue"
        />
        <StatCard
          title="Unique Titles"
          value={summary?.unique_content_count ?? '—'}
          subtitle="Distinct content watched"
          icon={Film}
          color="green"
        />
        <StatCard
          title="Fav Genre"
          value={summary?.favorite_genre ?? 'N/A'}
          subtitle={`Most used device: ${summary?.most_used_device ?? 'N/A'}`}
          icon={Tv}
          color="yellow"
        />
      </div>

      {/* Churn + Subscription row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Churn card */}
        <div className="card space-y-3">
          <div className="flex items-center gap-2">
            <TrendingDown className="text-brand-500" size={20} />
            <h2 className="font-semibold text-white">Churn Risk</h2>
          </div>
          {churn ? (
            <>
              <div className="flex items-center gap-3">
                <span className="text-4xl font-bold text-white">
                  {Math.round(churn.churn_probability * 100)}%
                </span>
                <RiskBadge level={churn.risk_level} />
              </div>
              <div className="w-full bg-gray-800 rounded-full h-2">
                <div
                  className="h-2 rounded-full bg-gradient-to-r from-green-500 via-yellow-500 to-red-500"
                  style={{ width: `${Math.round(churn.churn_probability * 100)}%` }}
                />
              </div>
              <p className="text-xs text-gray-500">
                Last predicted: {new Date(churn.predicted_at).toLocaleString()}
              </p>
            </>
          ) : (
            <p className="text-gray-500 text-sm">No prediction available yet.</p>
          )}
        </div>

        {/* Subscription card */}
        <div className="card space-y-3">
          <div className="flex items-center gap-2">
            <CreditCard className="text-brand-500" size={20} />
            <h2 className="font-semibold text-white">Subscription</h2>
          </div>
          {sub ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-400">Plan</span>
                <span className="text-white capitalize">{sub.plan}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Status</span>
                <span
                  className={
                    sub.status === 'active' ? 'text-green-400' : 'text-red-400'
                  }
                >
                  {sub.status}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Monthly price</span>
                <span className="text-white">${sub.monthly_price.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Auto-renew</span>
                <span className="text-white">{sub.auto_renew ? 'Yes' : 'No'}</span>
              </div>
            </div>
          ) : (
            <p className="text-gray-500 text-sm">No active subscription.</p>
          )}
        </div>
      </div>
    </div>
  )
}
