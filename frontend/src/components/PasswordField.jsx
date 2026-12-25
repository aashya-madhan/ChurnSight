import { useState } from 'react'

export default function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  error,
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <div className="flex gap-2">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          className="input"
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id + '-error' : undefined}
          required
        />
        <button
          type="button"
          className="btn-secondary shrink-0"
          aria-pressed={visible}
          aria-controls={id}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
      {error && <p id={id + '-error'} className="mt-1 text-xs text-danger" role="alert">{error}</p>}
    </div>
  )
}
