import { useState, type FormEvent } from 'react'
import { BodyFields } from '../components/profile/BodyFields.tsx'
import { Button } from '../components/ui/Button.tsx'
import { useProfile } from '../hooks/useProfile.tsx'
import { useToasts } from '../hooks/useToasts.tsx'
import { getSupabase } from '../lib/supabase.ts'
import {
  bodyDraftFromProfile,
  goalHint,
  metabolismFromBody,
  parseBodyDraft,
  type BodyDraft,
} from '../lib/profile.ts'
import { formatKcal } from '../utils/numbers.ts'

export function OnboardingPage() {
  const { profile, updateProfile } = useProfile()
  const { push } = useToasts()
  const [draft, setDraft] = useState<BodyDraft | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)

  if (!profile) return null
  const form = draft ?? bodyDraftFromProfile(profile)
  const parsed = parseBodyDraft(form)
  const preview = parsed.ok
    ? metabolismFromBody({
        sex: parsed.value.sex,
        age: parsed.value.age,
        heightCm: parsed.value.heightCm,
        weightKg: parsed.value.currentWeightKg,
        activityLevel: parsed.value.activityLevel,
        scenario: parsed.value.scenario,
      })
    : null
  const hint = parsed.ok ? goalHint(parsed.value) : null

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const result = parseBodyDraft(form)
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    const metabolism = metabolismFromBody({
      sex: result.value.sex,
      age: result.value.age,
      heightCm: result.value.heightCm,
      weightKg: result.value.currentWeightKg,
      activityLevel: result.value.activityLevel,
      scenario: result.value.scenario,
    })
    setPending(true)
    const ok = await updateProfile({
      ...result.value,
      bmr: metabolism.bmr,
      tdee: metabolism.tdee,
    })
    setPending(false)
    if (ok) push('Параметри збережено. Норму можна змінити в профілі.')
  }

  return (
    <main className="auth-wrap">
      <form className="auth-card stack" style={{ width: 'min(100%, 40rem)' }} noValidate onSubmit={onSubmit}>
        <div>
          <p className="text-sm font-semibold text-accent">Fit Track</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Почнімо з вас</h1>
          <p className="hint mt-1">
            Ці дані потрібні для BMR і TDEE. Їх можна змінити пізніше, історія записів при цьому
            лишається.
          </p>
        </div>
        <BodyFields
          draft={form}
          errors={errors}
          onChange={(patch) => setDraft({ ...form, ...patch })}
        />
        {hint ? <p className="hint">{hint}</p> : null}
        {preview ? (
          <div className="banner">
            <p className="font-semibold">Розрахунок Mifflin–St Jeor</p>
            <p className="mt-1">
              BMR {formatKcal(preview.bmr)} ккал · TDEE {formatKcal(preview.tdee)} ккал · ціль{' '}
              {formatKcal(preview.calories)} ккал
            </p>
            <p className="hint">
              Білки {preview.macros.proteinG} г · жири {preview.macros.fatG} г · вуглеводи{' '}
              {preview.macros.carbsG} г
            </p>
          </div>
        ) : null}
        <Button type="submit" block disabled={pending}>
          {pending ? 'Зберігаю…' : 'Зберегти і продовжити'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => void getSupabase().auth.signOut()}
        >
          Вийти
        </Button>
      </form>
    </main>
  )
}
