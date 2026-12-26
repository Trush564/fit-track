import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <button type="button" className="backdrop" aria-label="Закрити" onClick={onClose} />
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <div className="row-between">
          <h2 id="dialog-title" className="text-lg font-semibold">
            {title}
          </h2>
          <button type="button" className="icon-btn" aria-label="Закрити" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </>
  )
}
