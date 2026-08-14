import { useEffect, useState } from 'react'
import {
  churnOverview, allPredictions, predictAll,
  genreEngagement, planDistribution,
} from '../../services/api'
import StatCard from '../../components/StatCard'
import RiskBadge from '../../components/RiskBadge'
import toast from 'react-hot-toast'
import {
  Users, TrendingDown, BarChart2, RefreshCw,
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts'

const COLORS = ['#6366f1', '#22c55e', '#f59e0b', '#ef4444', '#3b82f6', '#a855f7']

export default function AdminAnalytics() {
  const [overview, setOverview] = useState(null)
  const [predictions, setPredictions] = useState([])
  const [genres, setGenres] = useState([])
  const [plans, setPlans] = useState([])
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)

  useEffect(() => { loadAll() }, [])

  async function loadAll() {
    setLoading(true)
    try {
      const [ovRes, predRes, genRes, planRes] = await Promise.all([
        churnOverview(), allPredictions(), genreEngagement(), planDistribution(),
      ])
      setOverview(ovRes.data)
      setPredictions(predRes.data)
      setGenres(genRes.data)
      setPlans(planRes.data)
    } catch {
      toast.error('Failed to load analytics')
    } finally {
      setLoading(false)
    }
  }

  async function handlePredictAll() {
    setRunning(true)
    try {
      await predictAll()
      await loadAll()
      toast.success('Predictions refreshed for all users')
    } catch {
      toast.error('Prediction run failed')
    } finally {
      setRunning(false)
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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <BarChart2 className="text-brand-500" size={24} />
            Admin Analytics
          </h1>
          <p className="text-gray-400 mt-1">Platform-wide churn and engagement overview</p>
        </div>
        <button
          className="btn-primary flex items-center gap-2"
          onClick={handlePredictAll}
          disabled={running}
        >
          <RefreshCw size={16} className={running ? 'animate-spin' : ''} />
          Run Predictions
        </button>
      </div>

      {/* Overview stats */}
      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title="Total Users" value={overview.total_users} icon={Users} color="indigo" />
          <StatCard title="Active Subs" value={overview.active_subscriptions} icon={TrendingDown} color="green" />
          <StatCard title="Cancelled Subs" value={overview.cancelled_subscriptions} icon={TrendingDown} color="red" />
          <StatCard
            title="Churn Rate"
            value={`${overview.churn_rate_percent}%`}
            subtitle={`High: ${overview.high_risk_users} | Med: ${overview.medium_risk_users} | Low: ${overview.low_risk_users}`}
            icon={TrendingDown}
            color="yellow"
          />
        </div>
      )}

      {/* Charts row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Genre engagement */}
        <div className="card">
          <h2 className="font-semibold text-white mb-4">Genre Watch Time (hours)</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={genres.map((g) => ({ ...g, hours: Math.round(g.total_watch_time_seconds / 3600) }))}>
              <XAxis dataKey="genre" tick={{ fill: '#9ca3af', fontSize: 11 }} />
              <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} />
              <Tooltip
                contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8 }}
                labelStyle={{ color: '#f9fafb' }}
              />
              <Bar dataKey="hours" fill="#6366f1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Plan distribution */}
        <div className="card">
          <h2 className="font-semibold text-white mb-4">Plan Distribution</h2>
          {plans.length === 0 ? (
            <p className="text-gray-500 text-sm text-center py-12">No active subscriptions yet</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={plans}
                  dataKey="count"
                  nameKey="plan"
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  label={({ plan, percentage }) => `${plan} ${percentage}%`}
                >
                  {plans.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8 }}
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Predictions table */}
      <div className="card overflow-hidden p-0">
        <div className="px-6 py-4 border-b border-gray-800">
          <h2 className="font-semibold text-white">All User Churn Predictions</h2>
        </div>
        {predictions.length === 0 ? (
          <p className="text-gray-500 text-sm text-center py-12">
            No predictions yet. Click "Run Predictions" above.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-800">
              <tr>
                {['User ID', 'Churn Probability', 'Risk Level', 'Predicted At'].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {predictions.map((p) => (
                <tr key={p.user_id} className="hover:bg-gray-800/50">
                  <td className="px-4 py-3 text-gray-300">#{p.user_id}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-24 bg-gray-800 rounded-full h-1.5">
                        <div
                          className="h-1.5 rounded-full bg-gradient-to-r from-green-500 via-yellow-500 to-red-500"
                          style={{ width: `${Math.round(p.churn_probability * 100)}%` }}
                        />
                      </div>
                      <span className="text-white">{Math.round(p.churn_probability * 100)}%</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <RiskBadge level={p.risk_level} />
                  </td>
                  <td className="px-4 py-3 text-gray-500 text-xs">
                    {new Date(p.predicted_at).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
