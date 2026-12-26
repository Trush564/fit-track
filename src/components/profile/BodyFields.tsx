import { ACTIVITY_OPTIONS, SCENARIO_OPTIONS, SEX_OPTIONS } from '../../lib/labels.ts'
import type { BodyDraft } from '../../lib/profile.ts'
import { Segmented } from '../ui/Segmented.tsx'
import { TextField } from '../ui/TextField.tsx'

export function BodyFields({
  draft,
  errors,
  onChange,
}: {
  draft: BodyDraft
  errors: Record<string, string>
  onChange: (patch: Partial<BodyDraft>) => void
}) {
  return (
    <>
      <TextField
        label="Ім’я"
        autoComplete="name"
        value={draft.name}
        error={errors.name}
        onChange={(event) => onChange({ name: event.target.value })}
      />
      <Segmented
        label="Стать"
        value={draft.sex}
        options={SEX_OPTIONS}
        error={errors.sex}
        onChange={(sex) => onChange({ sex })}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Вік"
          inputMode="numeric"
          value={draft.age}
          error={errors.age}
          onChange={(event) => onChange({ age: event.target.value })}
        />
        <TextField
          label="Зріст, см"
          inputMode="decimal"
          value={draft.heightCm}
          error={errors.heightCm}
          onChange={(event) => onChange({ heightCm: event.target.value })}
        />
        <TextField
          label="Поточна вага, кг"
          inputMode="decimal"
          value={draft.currentWeightKg}
          error={errors.currentWeightKg}
          onChange={(event) => onChange({ currentWeightKg: event.target.value })}
        />
        <TextField
          label="Цільова вага, кг"
          inputMode="decimal"
          value={draft.targetWeightKg}
          error={errors.targetWeightKg}
          onChange={(event) => onChange({ targetWeightKg: event.target.value })}
        />
      </div>
      <Segmented
        label="Рівень активності"
        value={draft.activityLevel}
        options={ACTIVITY_OPTIONS}
        onChange={(activityLevel) => onChange({ activityLevel })}
      />
      <Segmented
        label="Ціль"
        value={draft.scenario}
        options={SCENARIO_OPTIONS.map((item) => ({ value: item.value, label: item.label }))}
        onChange={(scenario) => onChange({ scenario })}
      />
      <p className="hint">{SCENARIO_OPTIONS.find((item) => item.value === draft.scenario)?.hint}</p>
    </>
  )
}
