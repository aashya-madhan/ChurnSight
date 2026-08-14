import { useEffect, useState } from 'react'
import { predictMyChurn, myEngagementSummary } from '../services/api'
import RiskBadge from '../components/RiskBadge'
import toast from 'react-hot-toast'
import { TrendingDown, RefreshCw } from 'lucide-react'
import { RadialBarChart, RadialBar, ResponsiveContainer, Tooltip } from 'recharts'

function fmt(seconds) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export default function ChurnRisk() {
  const [prediction, setPrediction] = useState(null)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  async function fetchData() {
    try {
      const [predRes, sumRes] = await Promise.all([
        predictMyChurn(),
        myEngagementSummary(),
      ])
      setPrediction(predRes.data)
      setSummary(sumRes.data)
    } catch {
      toast.error('Failed to load churn data')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => { fetchData() }, [])

  function handleRefresh() {
    setRefreshing(true)
    fetchData()
  }

  const riskColor = {
    high: '#ef4444',
    medium: '#f59e0b',
    low: '#22c55e',
  }

  const chartData = prediction
    ? [{ name: 'Churn Risk', value: Math.round(prediction.churn_probability * 100), fill: riskColor[prediction.risk_level] ?? '#6366f1' }]
    : []

  const tips = {
    high: [
      'Watch at least 3 titles this week to boost engagement',
      'Try a new genre — variety keeps subscribers longer',
      'Enable auto-renew to avoid accidental cancellation',
    ],
    medium: [
      'You\'re moderately engaged — try to watch more regularly',
      'Explore top-rated content in your favourite genre',
    ],
    low: [
      'Great engagement! Keep exploring new content.',
      'Consider upgrading your plan for more features.',
    ],
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <TrendingDown className="text-brand-500" size={24} />
            Your Churn Risk
          </h1>
          <p className="text-gray-400 mt-1">Understand the likelihood of you cancelling your subscription</p>
        </div>
        <button
          className="btn-secondary flex items-center gap-2"
          onClick={handleRefresh}
          disabled={refreshing}
        >
          <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Gauge */}
          <div className="card flex flex-col items-center gap-4">
            <h2 className="font-semibold text-white w-full">Churn Probability</h2>
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadialBarChart
                  innerRadius="60%"
                  outerRadius="100%"
                  data={chartData}
                  startAngle={180}
                  endAngle={0}
                >
                  <RadialBar dataKey="value" cornerRadius={10} />
                  <Tooltip formatter={(v) => `${v}%`} />
                </RadialBarChart>
              </ResponsiveContainer>
            </div>
            <div className="text-center">
              <p className="text-5xl font-bold text-white">
                {prediction ? Math.round(prediction.churn_probability * 100) : '—'}%
              </p>
              {prediction && <RiskBadge level={prediction.risk_level} />}
            </div>
          </div>

          {/* Signals */}
          <div className="card space-y-4">
            <h2 className="font-semibold text-white">Engagement Signals</h2>
            {summary && (
              <div className="space-y-3 text-sm">
                {[
                  ['Total watch time', fmt(summary.total_watch_time_seconds)],
                  ['Total events', summary.total_events],
                  ['Unique content', summary.unique_content_count],
                  ['Favourite genre', summary.favorite_genre ?? 'N/A'],
                  ['Most used device', summary.most_used_device ?? 'N/A'],
                  ['Last active', summary.last_active ? new Date(summary.last_active).toLocaleDateString() : 'Never'],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between">
                    <span className="text-gray-400">{label}</span>
                    <span className="text-white font-medium">{String(value)}</span>
                  </div>
                ))}
              </div>
            )}

            {prediction && (
              <div className="pt-4 border-t border-gray-800">
                <p className="text-xs font-semibold text-gray-400 uppercase mb-2">Recommendations</p>
                <ul className="space-y-2">
                  {(tips[prediction.risk_level] ?? tips.low).map((tip) => (
                    <li key={tip} className="text-sm text-gray-300 flex gap-2">
                      <span className="text-brand-400 shrink-0">→</span>
                      {tip}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
