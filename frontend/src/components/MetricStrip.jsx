export default function MetricStrip({ items }) {
  return (
    <dl className="surface grid grid-cols-2 lg:grid-cols-4">
      {items.map((item, index) => (
        <div
          key={item.label}
          className={`min-w-0 px-4 py-4 sm:px-5 sm:py-5 ${
            index % 2 === 1 ? 'border-l border-line' : ''
          } ${index >= 2 ? 'border-t border-line lg:border-t-0' : ''} ${
            index >= 1 ? 'lg:border-l lg:border-line' : ''
          }`}
        >
          <dt className="text-xs text-ink-soft">{item.label}</dt>
          <dd className="mt-2 break-words text-xl font-semibold leading-none tracking-tight text-plum tabular-nums min-[390px]:text-2xl sm:text-3xl xl:text-4xl">{item.value}</dd>
          {item.hint && <p className="mt-1 text-xs text-ink-soft leading-snug">{item.hint}</p>}
        </div>
      ))}
    </dl>
  )
}
