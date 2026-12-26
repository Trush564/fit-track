import { useEffect, useState, type ReactNode } from 'react'
import {
  BookOpen,
  Droplets,
  Dumbbell,
  House,
  Plus,
  Scale,
  TrendingUp,
  Users,
  UserRound,
  Utensils,
  X,
} from 'lucide-react'
import type { AppSection } from '../../types/index.ts'
import { useToasts } from '../../hooks/useToasts.tsx'
import { cn } from '../../utils/cn.ts'
import { useTracker } from '../../hooks/useTracker.tsx'

const NAV: Array<{ id: AppSection; label: string; icon: typeof House }> = [
  { id: 'today', label: 'Сьогодні', icon: House },
  { id: 'diary', label: 'Щоденник', icon: BookOpen },
  { id: 'progress', label: 'Прогрес', icon: TrendingUp },
  { id: 'groups', label: 'Групи', icon: Users },
  { id: 'profile', label: 'Профіль', icon: UserRound },
]

const QUICK: Array<{ id: string; label: string; text: string; icon: typeof Utensils }> = [
  { id: 'food', label: 'Їжа', text: 'Прийом їжі додасться в щоденнику.', icon: Utensils },
  { id: 'workout', label: 'Тренування', text: 'Тренування додасться в щоденнику.', icon: Dumbbell },
  { id: 'water', label: 'Вода', text: 'Вода додасться в щоденнику.', icon: Droplets },
  { id: 'weight', label: 'Вага', text: 'Вага додасться в щоденнику.', icon: Scale },
]

export function AppShell({
  section,
  onSection,
  children,
}: {
  section: AppSection
  onSection: (section: AppSection) => void
  children: ReactNode
}) {
  const { push } = useToasts()
  const { openQuick, offlinePending, isOnline } = useTracker()
  const [quickOpen, setQuickOpen] = useState(false)
  const title = NAV.find((item) => item.id === section)?.label ?? 'Fit Track'

  useEffect(() => {
    document.title = `${title} · Fit Track`
  }, [title])

  useEffect(() => {
    if (!quickOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setQuickOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [quickOpen])

  function chooseQuick(item: (typeof QUICK)[number]) {
    setQuickOpen(false)
    onSection('diary')
    if (item.id === 'food' || item.id === 'workout' || item.id === 'water' || item.id === 'weight') {
      openQuick(item.id, undefined, { today: true })
    } else {
      push(item.text)
    }
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="px-2 pb-6">
          <p className="text-xs font-semibold tracking-wide text-muted">Fit Track</p>
          <p className="text-lg font-semibold">Харчування і рух</p>
        </div>
        <nav className="stack" aria-label="Розділи">
          {NAV.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                className="side-link"
                aria-current={section === item.id ? 'page' : undefined}
                onClick={() => onSection(item.id)}
              >
                <Icon size={18} />
                {item.label}
              </button>
            )
          })}
        </nav>
        <div className="mt-auto px-1 pt-6">
          <button type="button" className="btn btn-primary btn-block" onClick={() => setQuickOpen(true)}>
            <Plus size={18} />
            Додати
          </button>
        </div>
      </aside>

      <div className="shell-main min-w-0">
        <header className="topbar">
          <div>
            <p className="text-xs font-semibold text-muted lg:hidden">Fit Track</p>
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          </div>
          {!isOnline || offlinePending > 0 ? (
            <span className="sync-badge" role="status">
              {!isOnline ? 'Офлайн' : `Очікує синхронізації: ${offlinePending}`}
            </span>
          ) : null}
        </header>
        <div className="page-pad">{children}</div>
      </div>

      <nav className="nav-mobile" aria-label="Розділи">
        {NAV.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              aria-current={section === item.id ? 'page' : undefined}
              onClick={() => onSection(item.id)}
            >
              <Icon size={20} />
              {item.label}
            </button>
          )
        })}
      </nav>

      <button
        type="button"
        className="fab"
        aria-label="Швидке додавання"
        onClick={() => setQuickOpen(true)}
      >
        <Plus size={26} />
      </button>

      {quickOpen ? (
        <>
          <button type="button" className="backdrop" aria-label="Закрити" onClick={() => setQuickOpen(false)} />
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="quick-title">
            <div className="flex items-center justify-between">
              <h2 id="quick-title" className="text-lg font-semibold">
                Додати
              </h2>
              <button type="button" className="icon-btn" aria-label="Закрити" onClick={() => setQuickOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {QUICK.map((item) => {
              const Icon = item.icon
              return (
                <button key={item.id} type="button" className={cn('action')} onClick={() => chooseQuick(item)}>
                  <Icon size={18} />
                  <span>
                    <span className="block font-semibold">{item.label}</span>
                    <span className="hint">{item.text}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </>
      ) : null}
    </div>
  )
}
