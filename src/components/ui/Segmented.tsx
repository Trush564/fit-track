type Option<T extends string> = {
  value: T
  label: string
}

type SegmentedProps<T extends string> = {
  label: string
  value: string
  options: Array<Option<T>>
  onChange: (value: T) => void
  error?: string
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  error,
}: SegmentedProps<T>) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {error ? <p className="field-error">{error}</p> : null}
    </fieldset>
  )
}
