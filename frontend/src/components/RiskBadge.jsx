export default function RiskBadge({ level }) {
  const map = {
    high:   'badge-high',
    medium: 'badge-medium',
    low:    'badge-low',
  }
  return (
    <span className={map[level] ?? 'badge-low'}>
      {level?.toUpperCase()}
    </span>
  )
}
