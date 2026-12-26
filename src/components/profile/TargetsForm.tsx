import { useState, type FormEvent } from 'react'
import { useProfile } from '../../hooks/useProfile.tsx'
import { useToasts } from '../../hooks/useToasts.tsx'
import {
  parseTargetsDraft,
  plannedMacros,
  profileMetabolism,
  targetsDraftFromProfile,
  type TargetsDraft,
} from '../../lib/profile.ts'
import { formatKcal, formatNumber } from '../../utils/numbers.ts'
import { Button } from '../ui/Button.tsx'
import { Segmented } from '../ui/Segmented.tsx'
import { TextField } from '../ui/TextField.tsx'

export function TargetsForm() {
  const { profile, updateProfile } = useProfile()
  const { push } = useToasts()
  const [draft, setDraft] = useState<TargetsDraft | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)

  if (!profile) return null
  const form = draft ?? targetsDraftFromProfile(profile)
  const metabolism = profileMetabolism(profile)
  const macros = plannedMacros(profile)

  function patch(next: Partial<TargetsDraft>) {
    setDraft({ ...form, ...next })
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseTargetsDraft(form)
    if (!parsed.ok) {
      setErrors(parsed.errors)
      return
    }
    setErrors({})
    setPending(true)
    const ok = await updateProfile(parsed.value)
    setPending(false)
    if (ok) {
      setDraft(null)
      push('Норму збережено.')
    }
  }

  async function resetAuto() {
    setPending(true)
    const ok = await updateProfile({
      manualKcal: null,
      manualProteinG: null,
      manualFatG: null,
      manualCarbsG: null,
    })
    setPending(false)
    if (ok) {
      setDraft(null)
      setErrors({})
      push('Знову діє автоматичний розрахунок.')
    }
  }

  const unit = form.macroInput === 'percent' ? '%' : 'г'

  return (
    <form className="stack" noValidate onSubmit={onSubmit}>
      {metabolism ? (
        <p className="hint">
          Розрахунок: BMR {formatKcal(metabolism.bmr)} ккал, TDEE {formatKcal(metabolism.tdee)} ккал,
          норма сценарію {formatKcal(metabolism.calories)} ккал. Білки {metabolism.macros.proteinG} г,
          жири {metabolism.macros.fatG} г, вуглеводи {metabolism.macros.carbsG} г.
        </p>
      ) : (
        <p className="hint">Спочатку збережіть зріст, вагу, вік і стать — тоді з’явиться розрахунок.</p>
      )}
      {macros && profile.manualKcal != null ? (
        <p className="hint">
          Зараз діє ручна норма {formatKcal(macros.calories)} ккал · Б {formatNumber(macros.proteinG)} г · Ж{' '}
          {formatNumber(macros.fatG)} г · В {formatNumber(macros.carbsG)} г.
        </p>
      ) : null}
      <TextField
        label="Калорії на день"
        inputMode="numeric"
        placeholder={metabolism ? String(metabolism.calories) : '2200'}
        hint="Порожнє поле повертає автоматичну норму, якщо БЖВ теж порожні."
        value={form.manualKcal}
        error={errors.manualKcal}
        onChange={(event) => patch({ manualKcal: event.target.value })}
      />
      <Segmented
        label="Як задавати БЖВ"
        value={form.macroInput}
        options={[
          { value: 'grams', label: 'У грамах' },
          { value: 'percent', label: 'У відсотках' },
        ]}
        onChange={(macroInput) => patch({ macroInput })}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField
          label={`Білки, ${unit}`}
          inputMode="decimal"
          value={form.protein}
          error={errors.protein}
          onChange={(event) => patch({ protein: event.target.value })}
        />
        <TextField
          label={`Жири, ${unit}`}
          inputMode="decimal"
          value={form.fat}
          error={errors.fat}
          onChange={(event) => patch({ fat: event.target.value })}
        />
        <TextField
          label={`Вуглеводи, ${unit}`}
          inputMode="decimal"
          value={form.carbs}
          error={errors.carbs}
          onChange={(event) => patch({ carbs: event.target.value })}
        />
      </div>
      {errors.macros ? <p className="field-error">{errors.macros}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? 'Зберігаю…' : 'Зберегти норму'}
        </Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={() => void resetAuto()}>
          Повернути розрахунок
        </Button>
      </div>
    </form>
  )
}
