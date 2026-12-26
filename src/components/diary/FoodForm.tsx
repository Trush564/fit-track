import { useState, type FormEvent } from 'react'
import { Button } from '../ui/Button.tsx'
import { Segmented } from '../ui/Segmented.tsx'
import { TextField } from '../ui/TextField.tsx'
import {
  emptyFoodDraft,
  newId,
  parseFoodDraft,
  type FoodDraft,
} from '../../lib/nutrition.ts'
import { parseDecimal } from '../../utils/numbers.ts'
import type { FoodUnit } from '../../types/tracking.ts'

const UNITS: Array<{ value: FoodUnit; label: string }> = [
  { value: 'g', label: 'г' },
  { value: 'ml', label: 'мл' },
  { value: 'piece', label: 'шт' },
  { value: 'portion', label: 'порція' },
]

export function FoodForm({
  initial,
  submitLabel,
  pending,
  onSubmit,
}: {
  initial?: FoodDraft
  submitLabel: string
  pending?: boolean
  onSubmit: (value: ReturnType<typeof parseFoodDraft> & { ok: true }) => Promise<void> | void
}) {
  const [draft, setDraft] = useState<FoodDraft>(initial ?? emptyFoodDraft())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [measureName, setMeasureName] = useState('')
  const [measureGrams, setMeasureGrams] = useState('')
  const servingGrams = parseDecimal(draft.servingGrams)
  const servingNutrition = servingGrams != null && servingGrams > 0
    ? {
        kcal: parseDecimal(draft.kcal),
        protein: parseDecimal(draft.protein),
        fat: parseDecimal(draft.fat),
        carbs: parseDecimal(draft.carbs),
      }
    : null

  function patch(partial: Partial<FoodDraft>) {
    setDraft((current) => ({ ...current, ...partial }))
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const parsed = parseFoodDraft(draft)
    if (!parsed.ok) {
      setErrors(parsed.errors)
      return
    }
    setErrors({})
    await onSubmit(parsed)
  }

  function addMeasure() {
    const grams = parseDecimal(measureGrams)
    const name = measureName.trim()
    if (!name || grams == null || grams <= 0) {
      setErrors((current) => ({ ...current, measures: 'Вкажіть назву міри і вагу в грамах.' }))
      return
    }
    patch({ measures: [...draft.measures, { id: newId(), name, grams }] })
    setMeasureName('')
    setMeasureGrams('')
    setErrors((current) => ({ ...current, measures: '' }))
  }

  return (
    <form className="stack" noValidate onSubmit={(event) => void save(event)}>
      <TextField
        label="Назва"
        value={draft.name}
        error={errors.name}
        onChange={(event) => patch({ name: event.target.value })}
      />
      <TextField
        label="Бренд"
        value={draft.brand}
        error={errors.brand}
        onChange={(event) => patch({ brand: event.target.value })}
      />
      <TextField
        label="Штрихкод"
        value={draft.barcode}
        inputMode="numeric"
        error={errors.barcode}
        onChange={(event) => patch({ barcode: event.target.value })}
      />
      <div className="stat-grid">
        <TextField label="Ккал / 100 г" value={draft.kcal} inputMode="decimal" error={errors.kcal} onChange={(event) => patch({ kcal: event.target.value })} />
        <TextField label="Білки" value={draft.protein} inputMode="decimal" error={errors.protein} onChange={(event) => patch({ protein: event.target.value })} />
        <TextField label="Жири" value={draft.fat} inputMode="decimal" error={errors.fat} onChange={(event) => patch({ fat: event.target.value })} />
        <TextField label="Вуглеводи" value={draft.carbs} inputMode="decimal" error={errors.carbs} onChange={(event) => patch({ carbs: event.target.value })} />
      </div>
      <Segmented label="Звичайна міра" value={draft.defaultUnit} options={UNITS} onChange={(defaultUnit) => patch({ defaultUnit })} />
      <TextField
        label="Вага однієї штуки або порції, г"
        value={draft.servingGrams}
        inputMode="decimal"
        hint="Потрібна, якщо записуєте продукт у штуках або порціях."
        error={errors.servingGrams}
        onChange={(event) => patch({ servingGrams: event.target.value })}
      />
      {servingGrams != null && servingNutrition && Object.values(servingNutrition).every((value) => value != null) ? (
        <p className="hint">
          На порцію {servingGrams} г: {((servingNutrition.kcal ?? 0) * servingGrams / 100).toFixed(1)} ккал ·
          {' '}Б {((servingNutrition.protein ?? 0) * servingGrams / 100).toFixed(1)} г ·
          {' '}Ж {((servingNutrition.fat ?? 0) * servingGrams / 100).toFixed(1)} г ·
          {' '}В {((servingNutrition.carbs ?? 0) * servingGrams / 100).toFixed(1)} г
        </p>
      ) : null}
      <div className="stack">
        <p className="label">Власні міри</p>
        {draft.measures.map((measure) => (
          <div key={measure.id} className="row-between">
            <span>
              {measure.name} · {measure.grams} г
            </span>
            <Button
              variant="ghost"
              onClick={() => patch({ measures: draft.measures.filter((item) => item.id !== measure.id) })}
            >
              Прибрати
            </Button>
          </div>
        ))}
        <div className="stat-grid">
          <TextField label="Назва міри" value={measureName} onChange={(event) => setMeasureName(event.target.value)} />
          <TextField label="Грами" value={measureGrams} inputMode="decimal" onChange={(event) => setMeasureGrams(event.target.value)} />
        </div>
        {errors.measures ? <p className="field-error">{errors.measures}</p> : null}
        <Button variant="secondary" onClick={addMeasure}>
          Додати міру
        </Button>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? 'Зберігаю…' : submitLabel}
      </Button>
    </form>
  )
}
