const STYLES = {
  high: 'bg-danger-soft text-danger',
  medium: 'bg-warn-soft text-warn',
  low: 'bg-ok-soft text-ok',
  unassessed: 'bg-plum-soft text-plum',
  legacy: 'bg-canvas text-ink-soft border border-line',
  cancelled: 'bg-warn-soft text-warn',
  unknown: 'bg-canvas text-ink-soft border border-line',
  none: 'bg-canvas text-ink-soft border border-line',
}

const LABELS = {
  high: 'High risk',
  medium: 'Medium risk',
  low: 'Low risk',
  unassessed: 'Unassessed',
  legacy: 'Legacy record',
  cancelled: 'Cancelled',
  unknown: 'Unknown',
  none: 'No subscription',
}

export default function RiskBadge({ level, label }) {
  const key = STYLES[level] ? level : 'unknown'
  return (
    <span className={`inline-flex items-center rounded-sm px-1.5 py-0.5 text-xs font-medium ${STYLES[key]}`}>
      {label || LABELS[key] || level || 'Unknown'}
    </span>
  )
}
