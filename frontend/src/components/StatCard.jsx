export default function StatCard({ title, value, subtitle }) {
  return (
    <div className="surface px-4 py-3">
      <p className="text-xs text-ink-soft">{title}</p>
      <p className="mt-1 text-xl font-semibold text-ink tabular-nums">{value}</p>
      {subtitle && <p className="mt-1 text-xs text-ink-soft">{subtitle}</p>}
    </div>
  )
}
