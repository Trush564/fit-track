import { ChevronDown, ChevronUp } from 'lucide-react'
import { useProfile } from '../../hooks/useProfile.tsx'
import { useToasts } from '../../hooks/useToasts.tsx'
import { HOME_CARDS } from '../../lib/labels.ts'
import { visibleHomeCards } from '../../lib/profile.ts'
import type { HomeCardId } from '../../types/index.ts'

export function HomeCardsForm() {
  const { profile, updateProfile } = useProfile()
  const { push } = useToasts()
  if (!profile) return null

  const current = profile
  const visible = visibleHomeCards(current)

  function move(index: number, delta: number) {
    const order = [...current.homeCardOrder]
    const nextIndex = index + delta
    if (nextIndex < 0 || nextIndex >= order.length) return
    const moving = order[index]
    const swap = order[nextIndex]
    if (!moving || !swap) return
    order[index] = swap
    order[nextIndex] = moving
    void updateProfile({ homeCardOrder: order })
  }

  function toggle(id: HomeCardId) {
    const hidden = current.homeHiddenCards.includes(id)
    if (!hidden && visible.length <= 1) {
      push('На головній має лишитися хоча б одна картка.', 'err')
      return
    }
    const homeHiddenCards = hidden
      ? current.homeHiddenCards.filter((item) => item !== id)
      : [...current.homeHiddenCards, id]
    void updateProfile({ homeHiddenCards })
  }

  return (
    <ul className="stack">
      {current.homeCardOrder.map((id, index) => {
        const card = HOME_CARDS.find((item) => item.id === id)
        if (!card) return null
        const shown = !current.homeHiddenCards.includes(id)
        return (
          <li key={id} className="flex items-center gap-2">
            <button
              type="button"
              className="icon-btn"
              aria-label={`Вище: ${card.label}`}
              disabled={index === 0}
              onClick={() => move(index, -1)}
            >
              <ChevronUp size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Нижче: ${card.label}`}
              disabled={index === current.homeCardOrder.length - 1}
              onClick={() => move(index, 1)}
            >
              <ChevronDown size={16} />
            </button>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{card.label}</span>
              <span className="hint">{card.description}</span>
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              aria-pressed={shown}
              onClick={() => toggle(id)}
            >
              {shown ? 'Видно' : 'Приховано'}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
