import { useRef, useState, type FormEvent } from 'react'
import { AntiSlipPanel } from '../components/profile/AntiSlipPanel.tsx'
import { BodyFields } from '../components/profile/BodyFields.tsx'
import { HomeCardsForm } from '../components/profile/HomeCardsForm.tsx'
import { QrButton } from '../components/profile/QrButton.tsx'
import { TargetsForm } from '../components/profile/TargetsForm.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Segmented } from '../components/ui/Segmented.tsx'
import { Switch } from '../components/ui/Switch.tsx'
import { useAuth } from '../hooks/useAuth.tsx'
import { useProfile } from '../hooks/useProfile.tsx'
import { useToasts } from '../hooks/useToasts.tsx'
import { useTracker } from '../hooks/useTracker.tsx'
import { THEME_OPTIONS } from '../lib/labels.ts'
import { getSupabase } from '../lib/supabase.ts'
import {
  bodyDraftFromProfile,
  goalHint,
  metabolismFromBody,
  parseBodyDraft,
  type BodyDraft,
} from '../lib/profile.ts'
import type { ThemePreference } from '../types/index.ts'
import { buildExport, bundleToCsv, downloadText, importBundle, parseImport } from '../lib/portability.ts'
import { saveReminder, deleteReminder } from '../lib/trackingDb.ts'
import { TextField } from '../components/ui/TextField.tsx'

export function ProfilePage() {
  const { user } = useAuth()
  const { profile, updateProfile, reload } = useProfile()
  const { push } = useToasts()
  const tracker = useTracker()
  const importRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<BodyDraft | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const [waterGoal, setWaterGoal] = useState(String(tracker.waterGoalMl))
  const [portabilityBusy, setPortabilityBusy] = useState(false)

  if (!profile) return null
  const form = draft ?? bodyDraftFromProfile(profile)
  const parsed = parseBodyDraft(form)
  const hint = parsed.ok ? goalHint(parsed.value) : null

  async function saveBody(event: FormEvent) {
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
    if (ok) {
      setDraft(null)
      setErrors({})
      push('Параметри оновлено. Минулі записи лишилися.')
    }
  }

  function setTheme(theme: ThemePreference) {
    void updateProfile({ theme })
  }

  async function exportData(format: 'json' | 'csv') {
    if (!user) return
    setPortabilityBusy(true)
    try {
      const bundle = await buildExport(user.id)
      const content = format === 'json' ? JSON.stringify(bundle, null, 2) : bundleToCsv(bundle)
      downloadText(`fit-track-${new Date().toISOString().slice(0, 10)}.${format}`, content, format === 'json' ? 'application/json' : 'text/csv;charset=utf-8')
      push(`Експорт ${format.toUpperCase()} готовий.`)
    } catch (reason) {
      push(reason instanceof Error ? reason.message : 'Не вдалося експортувати дані.', 'err')
    } finally {
      setPortabilityBusy(false)
    }
  }

  async function importData(file: File | undefined) {
    if (!user || !file) return
    if (!confirm('Імпорт оновить відповідні записи у вашому профілі. Продовжити?')) return
    setPortabilityBusy(true)
    try {
      const bundle = parseImport(await file.text())
      await importBundle(user.id, bundle)
      if (bundle.settings?.waterGoalMl) {
        tracker.setWaterGoal(bundle.settings.waterGoalMl)
        setWaterGoal(String(bundle.settings.waterGoalMl))
      }
      await Promise.all([tracker.reload(), reload()])
      push('Дані імпортовано.')
    } catch (reason) {
      push(reason instanceof Error ? reason.message : 'Не вдалося імпортувати дані.', 'err')
    } finally {
      setPortabilityBusy(false)
      if (importRef.current) importRef.current.value = ''
    }
  }

  async function saveWaterGoal() {
    const amount = Number(waterGoal.replace(',', '.'))
    if (!(amount > 0) || amount > 10000) {
      push('Вкажіть ціль води від 1 до 10 000 мл.', 'err')
      return
    }
    tracker.setWaterGoal(amount)
    push('Денну ціль води збережено.')
  }

  function editReminder(reminder: (typeof tracker.reminders)[number]) {
    const text = prompt('Текст нагадування:', reminder.text)
    if (!text?.trim()) return
    const time = prompt('Час (ГГ:ХХ):', reminder.time)
    if (!time || !/^\d{2}:\d{2}$/.test(time)) return
    const daysText = prompt('Дні тижня через кому (1 — понеділок, 7 — неділя):', reminder.days.join(','))
    if (daysText == null) return
    const days = [...new Set(daysText.split(',').map((day) => Number(day.trim())).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))]
    if (days.length === 0) {
      push('Оберіть хоча б один день тижня.', 'err')
      return
    }
    void tracker.run(() => saveReminder(tracker.userId, { ...reminder, text: text.trim(), time, days }), 'Нагадування оновлено.')
  }

  return (
    <div className="stack">
      <section className="card stack">
        <h2 className="text-lg font-semibold">Акаунт</h2>
        <p>{user?.email}</p>
        <p className="hint">Відкрита реєстрація, без підписки.</p>
      </section>

      <section className="card stack">
        <h2 className="text-lg font-semibold">Вигляд</h2>
        <Segmented label="Тема" value={profile.theme} options={THEME_OPTIONS} onChange={setTheme} />
        <Switch
          checked={profile.compactMode}
          label="Компактний режим"
          description="Менше відступів, цифри лишаються головними."
          onChange={(compactMode) => void updateProfile({ compactMode })}
        />
      </section>

      <section className="card">
        <form className="stack" noValidate onSubmit={saveBody}>
          <h2 className="text-lg font-semibold">Параметри і ціль</h2>
          <p className="hint">
            Зміна сценарію перераховує BMR і TDEE. Записи їжі, ваги і тренувань не зникають.
          </p>
          <BodyFields
            draft={form}
            errors={errors}
            onChange={(patch) => setDraft({ ...form, ...patch })}
          />
          {hint ? <p className="hint">{hint}</p> : null}
          <Button type="submit" disabled={pending}>
            {pending ? 'Зберігаю…' : 'Зберегти параметри'}
          </Button>
        </form>
      </section>

      <section className="card stack">
        <h2 className="text-lg font-semibold">Норма калорій і БЖВ</h2>
        <TargetsForm />
        <Switch
          checked={profile.countBurnedKcal}
          label="Враховувати спалені калорії у денній нормі"
          description="Якщо увімкнено, калорії тренування додаються до сьогоднішньої межі. БЖВ лишаються від базової цілі."
          onChange={(countBurnedKcal) => void updateProfile({ countBurnedKcal })}
        />
      </section>

      <section className="card stack">
        <h2 className="text-lg font-semibold">Ціль води</h2>
        <div className="row"><TextField label="Мілілітрів на день" inputMode="numeric" value={waterGoal} onChange={(event) => setWaterGoal(event.target.value)} /><Button onClick={() => void saveWaterGoal()}>Зберегти</Button></div>
      </section>

      <section className="card stack">
        <h2 className="text-lg font-semibold">Нагадування</h2>
        <p className="hint">Потрібен дозвіл браузера на сповіщення; вони показуються, поки застосунок відкритий.</p>
        {tracker.reminders.map((reminder) => <div key={reminder.id} className="row-between log-row">
          <span>{reminder.time} · {reminder.text} · дні: {reminder.days.join(', ')}</span>
          <div className="row">
            <Button variant="secondary" onClick={() => editReminder(reminder)}>Редагувати</Button>
            <Button variant="secondary" onClick={() => void tracker.run(() => saveReminder(tracker.userId, { ...reminder, enabled: !reminder.enabled }), reminder.enabled ? 'Нагадування вимкнено.' : 'Нагадування увімкнено.')}>{reminder.enabled ? 'Вимкнути' : 'Увімкнути'}</Button>
            <Button variant="ghost" aria-label="Видалити нагадування" onClick={() => void tracker.run(() => deleteReminder(tracker.userId, reminder.id))}>Видалити</Button>
          </div>
        </div>)}
      </section>

      <section className="card stack">
        <h2 className="text-lg font-semibold">Підтримка / пауза</h2>
        <Switch
          checked={profile.pauseMode}
          label="Режим паузи"
          description="Перебір не підсвічується червоним і не ламає серію днів. Цифри лишаються видимими."
          onChange={(pauseMode) => void updateProfile({ pauseMode })}
        />
        <AntiSlipPanel />
      </section>

      <section className="card stack">
        <h2 className="text-lg font-semibold">Картки на екрані «Сьогодні»</h2>
        <p className="hint">Порядок зверху вниз. Прихована картка зникає з головної, дані при цьому зберігаються.</p>
        <HomeCardsForm />
      </section>

      <section className="card stack">
        <h2 className="text-lg font-semibold">Відкрити на іншому пристрої</h2>
        <QrButton />
      </section>

      <section className="card stack">
        <h2 className="text-lg font-semibold">Експорт та імпорт</h2>
        <p className="hint">Резервна копія містить налаштування профілю, продукти, записи щоденника, воду, вагу, тренування, заміри, плани й нагадування.</p>
        <div className="row">
          <Button variant="secondary" disabled={portabilityBusy} onClick={() => void exportData('json')}>Експорт JSON</Button>
          <Button variant="secondary" disabled={portabilityBusy} onClick={() => void exportData('csv')}>Експорт CSV</Button>
          <Button disabled={portabilityBusy} onClick={() => importRef.current?.click()}>{portabilityBusy ? 'Обробка…' : 'Імпорт JSON / CSV'}</Button>
          <input ref={importRef} className="sr-only" type="file" accept=".json,.csv,application/json,text/csv" onChange={(event) => void importData(event.target.files?.[0])} />
        </div>
      </section>

      <Button variant="secondary" onClick={() => void getSupabase().auth.signOut()}>
        Вийти
      </Button>
    </div>
  )
}
