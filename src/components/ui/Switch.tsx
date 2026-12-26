type SwitchProps = {
  checked: boolean
  label: string
  description?: string
  onChange: (checked: boolean) => void
}

export function Switch({ checked, label, description, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="switch-row"
      onClick={() => onChange(!checked)}
    >
      <span>
        <span className="block font-semibold">{label}</span>
        {description ? <span className="hint">{description}</span> : null}
      </span>
      <span className={checked ? 'switch on' : 'switch'} aria-hidden="true" />
    </button>
  )
}
