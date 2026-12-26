import type { ReactNode } from 'react'

export function EmptyState({
  icon,
  title,
  text,
}: {
  icon: ReactNode
  title: string
  text: string
}) {
  return (
    <div className="empty">
      {icon}
      <p className="font-semibold">{title}</p>
      <p className="hint">{text}</p>
    </div>
  )
}
