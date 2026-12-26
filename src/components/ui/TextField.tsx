import { useId, type InputHTMLAttributes } from 'react'

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  hint?: string
  error?: string
}

export function TextField({ label, hint, error, id, ...props }: TextFieldProps) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const message = error || hint
  const messageId = message ? `${fieldId}-msg` : undefined

  return (
    <div>
      <label className="label" htmlFor={fieldId}>
        {label}
      </label>
      <input
        id={fieldId}
        className="input"
        aria-invalid={Boolean(error)}
        aria-describedby={messageId}
        {...props}
      />
      {message ? (
        <p id={messageId} className={error ? 'field-error' : 'hint'}>
          {message}
        </p>
      ) : null}
    </div>
  )
}
