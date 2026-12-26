import { useState } from 'react'
import { useProfile } from '../../hooks/useProfile.tsx'
import { useTodaySnapshot } from '../../hooks/useTodaySnapshot.ts'
import { useToasts } from '../../hooks/useToasts.tsx'
import {
  activeAntiSlip,
  antiSlipWindow,
  baseCalorieTarget,
  profileMetabolism,
} from '../../lib/profile.ts'
import { formatUkDate } from '../../utils/dates.ts'
import { antiSlipRecalc } from '../../utils/formulas.ts'
import { formatKcal } from '../../utils/numbers.ts'
import { Button } from '../ui/Button.tsx'
import { Segmented } from '../ui/Segmented.tsx'

const DAY_OPTIONS = [3, 4, 5, 6, 7].map((day) => ({
  value: String(day),
  label: String(day),
}))

export function AntiSlipPanel() {
  const { profile, updateProfile } = useProfile()
  const { push } = useToasts()
  const snapshot = useTodaySnapshot(profile?.id)
  const [open, setOpen] = useState(false)
  const [days, setDays] = useState('5')
  const [pending, setPending] = useState(false)

  if (!profile) return null

  const base = baseCalorieTarget(profile, snapshot.today)
  const planKcal = activeAntiSlip(profile, snapshot.today)
  const surplus = base == null ? null : Math.round(snapshot.consumedKcal - base)
  const dayCount = Number(days)
  const proposal =
    base != null && surplus != null && surplus > 0
      ? antiSlipRecalc({
          targetCalories: base,
          consumedCalories: snapshot.consumedKcal,
          daysLeft: dayCount,
          bmr: profile.bmr ?? profileMetabolism(profile)?.bmr,
        })
      : null

  async function applyPlan() {
    if (!proposal) return
    const window = antiSlipWindow(snapshot.today, dayCount)
    setPending(true)
    const ok = await updateProfile({
      antiSlipKcal: proposal.adjustedDailyTarget,
      antiSlipFrom: window.from,
      antiSlipUntil: window.until,
    })
    setPending(false)
    if (ok) {
      push(`Норму пом’якшено до ${formatKcal(proposal.adjustedDailyTarget)} ккал.`)
      setOpen(false)
    }
  }

  async function clearPlan() {
    setPending(true)
    const ok = await updateProfile({
      antiSlipKcal: null,
      antiSlipFrom: null,
      antiSlipUntil: null,
    })
    setPending(false)
    if (ok) {
      push('Звичайна норма знову діє.')
      setOpen(false)
    }
  }

  return (
    <div className="stack">
      <p className="hint">
        Якщо день вийшов ситнішим, зайві калорії можна спокійно розкласти на кілька наступних днів.
        Історія записів при цьому не змінюється.
      </p>
      {planKcal != null && profile.antiSlipFrom && profile.antiSlipUntil ? (
        <p className="banner banner-calm">
          Зараз діє м’яка норма {formatKcal(planKcal)} ккал з {formatUkDate(profile.antiSlipFrom)} до{' '}
          {formatUkDate(profile.antiSlipUntil)}.
        </p>
      ) : null}
      <Button variant="secondary" onClick={() => setOpen((value) => !value)}>
        Анти-зрив
      </Button>
      {open ? (
        <div className="stack">
          {!snapshot.loaded ? <p className="hint">Дивлюсь записи за сьогодні…</p> : null}
          {snapshot.loaded && (surplus == null || surplus <= 0) ? (
            <p className="banner banner-calm">
              {snapshot.foodCount === 0
                ? 'Сьогодні ще немає записів їжі, тож розкладати нічого.'
                : 'Перебору відносно базової норми немає. Можна лишити все як є.'}
            </p>
          ) : null}
          {proposal ? (
            <>
              <p>
                Зайві {formatKcal(proposal.surplus)} ккал можна розкласти на кілька днів. Зниження за
                день — {formatKcal(proposal.appliedReduction)} ккал, орієнтир{' '}
                {formatKcal(proposal.adjustedDailyTarget)} ккал.
                {proposal.capped
                  ? ' Зниження обмежене, щоб норма не падала різко: частина надлишку лишається поза цими днями.'
                  : ''}
              </p>
              <Segmented
                label="На скільки днів розкласти"
                value={days}
                options={DAY_OPTIONS}
                onChange={setDays}
              />
              <p className="hint">
                Нова норма почне діяти з завтра і не включає спалені калорії: якщо їхній перемикач
                увімкнений, вони й далі додаються зверху кожного дня.
              </p>
            </>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending || !proposal} onClick={() => void applyPlan()}>
              Розкласти на {days} дн.
            </Button>
            <Button variant="secondary" disabled={pending || planKcal == null} onClick={() => void clearPlan()}>
              Повернутися до звичайної норми
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
