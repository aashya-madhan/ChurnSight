export function LoadingBlock({ label = 'Loading' }) {
  return (
    <div className="surface px-4 py-8 text-center text-sm text-ink-soft" role="status">
      {label}
    </div>
  )
}

export function ErrorBlock({ message, onRetry }) {
  return (
    <div className="surface border-danger/30 px-4 py-4" role="alert">
      <p className="text-sm text-danger">{message}</p>
      {onRetry && (
        <button type="button" className="btn-secondary mt-3" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

export function EmptyBlock({ title, detail, action }) {
  return (
    <div className="surface border-dashed px-5 py-7 sm:px-6">
      <p className="text-base font-semibold text-ink">{title}</p>
      {detail && <p className="mt-1 max-w-prose text-sm leading-relaxed text-ink-soft">{detail}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
