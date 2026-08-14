import clsx from 'clsx'

export default function StatCard({ title, value, subtitle, icon: Icon, color = 'indigo' }) {
  const colorMap = {
    indigo: 'text-indigo-400 bg-indigo-900/30',
    red:    'text-red-400 bg-red-900/30',
    green:  'text-green-400 bg-green-900/30',
    yellow: 'text-yellow-400 bg-yellow-900/30',
    blue:   'text-blue-400 bg-blue-900/30',
  }

  return (
    <div className="card flex items-start gap-4">
      {Icon && (
        <div className={clsx('p-3 rounded-xl', colorMap[color] ?? colorMap.indigo)}>
          <Icon size={22} />
        </div>
      )}
      <div>
        <p className="text-sm text-gray-400">{title}</p>
        <p className="text-2xl font-bold text-white mt-0.5">{value}</p>
        {subtitle && <p className="text-xs text-gray-500 mt-1">{subtitle}</p>}
      </div>
    </div>
  )
}
