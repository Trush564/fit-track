import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Copy, LogOut, Plus, RefreshCw, Shield, Trash2, Users } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Button } from '../components/ui/Button.tsx'
import { EmptyState } from '../components/ui/EmptyState.tsx'
import { Modal } from '../components/ui/Modal.tsx'
import { Switch } from '../components/ui/Switch.tsx'
import { TextField } from '../components/ui/TextField.tsx'
import { useAuth } from '../hooks/useAuth.tsx'
import { useToasts } from '../hooks/useToasts.tsx'
import { useTracker } from '../hooks/useTracker.tsx'
import { getSupabase } from '../lib/supabase.ts'
import { addIsoDays, todayInKyiv } from '../utils/dates.ts'
import { formatKcal, formatNumber } from '../utils/numbers.ts'

type GroupMeta = { id: string; name: string; type: 'pair' | 'team'; invite_code: string; owner_id: string }
type Visibility = {
  exact_weight: boolean
  relative_weight_delta: boolean
  measurements: boolean
  calories: boolean
  calories_percent_only: boolean
  macros: boolean
  workouts: boolean
  workout_fact_only: boolean
  water: boolean
  weekly_balance: boolean
  allow_all_hidden: boolean
  measurement_visibility: Record<string, boolean>
}
type SharedMember = {
  user_id: string
  name: string
  role: 'owner' | 'member'
  weight_kg?: number
  weight_date?: string
  weight_delta_kg?: number
  measurements?: Array<{ measurement_type_id: string; name: string; unit: string; value: number; log_date: string }>
  calories?: number
  calories_percent?: number
  protein_g?: number
  fat_g?: number
  carbs_g?: number
  workouts?: Array<{ name: string; duration_min: number; intensity: string; kcal_burned: number }>
  workout_done?: boolean
  water_ml?: number
  weekly_balance?: Record<string, number>
  streak_days?: number
  reactions_today?: { fire: number; muscle: number; clap: number }
}
type Challenge = { id: string; title: string; goal_type: string; goal_value: number; unit: string | null; start_date: string; end_date: string; progress_value: number }
type GroupDashboard = { group_id: string; name: string; type: 'pair' | 'team'; date: string; members: SharedMember[]; challenges: Challenge[] }

const EMPTY_VISIBILITY: Visibility = {
  exact_weight: false,
  relative_weight_delta: false,
  measurements: false,
  calories: false,
  calories_percent_only: false,
  macros: false,
  workouts: false,
  workout_fact_only: false,
  water: false,
  weekly_balance: false,
  allow_all_hidden: true,
  measurement_visibility: {},
}

const BASE_CHALLENGES = [
  { title: 'Вода щодня', goal_type: 'water_days', goal_value: 7, unit: 'днів' },
  { title: 'Рухаємося разом', goal_type: 'workout_days', goal_value: 3, unit: 'тренувань' },
  { title: 'Тиждень турботи', goal_type: 'active_days', goal_value: 5, unit: 'днів' },
]

export function GroupsPage({ joinCode: routeJoinCode, onJoined }: { joinCode?: string; onJoined?: () => void } = {}) {
  const { user } = useAuth()
  const { push } = useToasts()
  const tracker = useTracker()
  const [groups, setGroups] = useState<GroupMeta[]>([])
  const [dashboards, setDashboards] = useState<GroupDashboard[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<'create' | 'join' | 'privacy' | 'challenge' | null>(null)
  const [activeGroup, setActiveGroup] = useState<GroupMeta | null>(null)
  const [joinCode, setJoinCode] = useState('')
  const [joinPreview, setJoinPreview] = useState<{ id: string; name: string; type: 'pair' | 'team'; member_count: number; can_join: boolean } | null>(null)
  const [groupName, setGroupName] = useState('')
  const [groupType, setGroupType] = useState<'pair' | 'team'>('pair')
  const [visibility, setVisibility] = useState<Visibility>(EMPTY_VISIBILITY)
  const [challengeGroup, setChallengeGroup] = useState<GroupMeta | null>(null)
  const [pending, setPending] = useState(false)

  const measurementTypes = tracker.measurementTypes.filter((item) => !item.isHidden)

  const reload = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const { data: membershipRows, error: membershipError } = await getSupabase()
        .from('group_members').select('group_id').eq('user_id', user.id)
      if (membershipError) throw new Error(membershipError.message)
      const ids = (membershipRows ?? []).map((row) => row.group_id)
      if (ids.length === 0) {
        setGroups([])
        setDashboards([])
        return
      }
      const { data: groupRows, error: groupError } = await getSupabase()
        .from('groups').select('id,name,type,invite_code,owner_id').in('id', ids)
      if (groupError) throw new Error(groupError.message)
      const nextGroups = (groupRows ?? []) as GroupMeta[]
      setGroups(nextGroups)
      const nextDashboards = await Promise.all(nextGroups.map(async (group) => {
        const { data, error } = await getSupabase().rpc('get_group_dashboard', { p_group_id: group.id })
        if (error) throw new Error(error.message)
        return data as GroupDashboard
      }))
      setDashboards(nextDashboards)
    } catch (reason) {
      push(reason instanceof Error ? reason.message : 'Не вдалося завантажити групи.', 'err')
    } finally {
      setLoading(false)
    }
  }, [push, user])

  useEffect(() => { void reload() }, [reload])
  useEffect(() => {
    if (!routeJoinCode) return
    setJoinCode(routeJoinCode.toUpperCase())
    setModal('join')
  }, [routeJoinCode])

  const openPrivacy = useCallback(async (group: GroupMeta) => {
    setActiveGroup(group)
    setVisibility(EMPTY_VISIBILITY)
    const { data, error } = await getSupabase().from('privacy_settings').select('*')
      .eq('group_id', group.id).eq('user_id', user?.id).maybeSingle()
    if (error) {
      push(error.message, 'err')
      return
    }
    if (data) setVisibility({
      exact_weight: data.exact_weight,
      relative_weight_delta: data.relative_weight_delta,
      measurements: data.measurements,
      calories: data.calories,
      calories_percent_only: data.calories_percent_only,
      macros: data.macros,
      workouts: data.workouts,
      workout_fact_only: data.workout_fact_only,
      water: data.water,
      weekly_balance: data.weekly_balance,
      allow_all_hidden: data.allow_all_hidden,
      measurement_visibility: (data.measurement_visibility ?? {}) as Record<string, boolean>,
    })
    setModal('privacy')
  }, [push, user?.id])

  async function saveVisibility(groupId: string, value: Visibility) {
    if (!user) return
    const { error } = await getSupabase().from('privacy_settings').upsert({
      user_id: user.id,
      group_id: groupId,
      ...value,
    }, { onConflict: 'user_id,group_id' })
    if (error) throw new Error(error.message)
  }

  async function createGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !groupName.trim()) return
    const draftVisibility = visibility
    setPending(true)
    try {
      const { data, error } = await getSupabase().from('groups')
        .insert({ name: groupName.trim(), type: groupType, owner_id: user.id })
        .select('id,name,type,invite_code,owner_id').single()
      if (error) throw new Error(error.message)
      await saveVisibility(data.id, draftVisibility)
      setModal(null)
      setGroupName('')
      await reload()
      push('Групу створено. Ваші дані залишаються прихованими, доки ви самі не ввімкнете показники.')
    } catch (reason) {
      push(reason instanceof Error ? reason.message : 'Не вдалося створити групу.', 'err')
    } finally {
      setPending(false)
    }
  }

  async function previewInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    try {
      const normalized = joinCode.trim().toUpperCase()
      const { data, error } = await getSupabase().rpc('preview_group_invite', { p_code: normalized })
      if (error) throw new Error(error.message)
      const result = data as NonNullable<typeof joinPreview>
      setJoinPreview(result)
      setActiveGroup({ id: result.id, name: result.name, type: result.type, invite_code: normalized, owner_id: '' })
      setVisibility(EMPTY_VISIBILITY)
    } catch (reason) {
      push(reason instanceof Error ? reason.message : 'Не вдалося перевірити код.', 'err')
      setJoinPreview(null)
    } finally {
      setPending(false)
    }
  }

  async function joinGroup() {
    if (!activeGroup || !joinPreview?.can_join || !user) return
    setPending(true)
    try {
      const { error } = await getSupabase().rpc('join_group_by_code', { p_code: joinCode.trim().toUpperCase() })
      if (error) throw new Error(error.message)
      await saveVisibility(activeGroup.id, visibility)
      setModal(null)
      setJoinPreview(null)
      await reload()
      push('Ви приєдналися до групи.')
      onJoined?.()
    } catch (reason) {
      push(reason instanceof Error ? reason.message : 'Не вдалося приєднатися до групи.', 'err')
    } finally {
      setPending(false)
    }
  }

  async function saveGroupPrivacy() {
    if (!activeGroup) return
    setPending(true)
    try {
      await saveVisibility(activeGroup.id, visibility)
      setModal(null)
      await reload()
      push('Приватність оновлено.')
    } catch (reason) {
      push(reason instanceof Error ? reason.message : 'Не вдалося зберегти приватність.', 'err')
    } finally {
      setPending(false)
    }
  }

  async function rotateInvite(group: GroupMeta) {
    if (!confirm('Старе запрошення перестане працювати. Оновити код?')) return
    const { error } = await getSupabase().rpc('rotate_group_invite', { p_group_id: group.id })
    if (error) push(error.message, 'err')
    else {
      push('Код запрошення оновлено.')
      await reload()
    }
  }

  async function removeMember(group: GroupMeta, member: SharedMember) {
    if (!confirm(`Видалити ${member.name} з групи?`)) return
    const { error } = await getSupabase().from('group_members').delete()
      .eq('group_id', group.id).eq('user_id', member.user_id).eq('role', 'member')
    if (error) push(error.message, 'err')
    else {
      push('Учасника видалено.')
      await reload()
    }
  }

  async function leaveGroup(group: GroupMeta) {
    if (!confirm(`Вийти з групи «${group.name}»?`)) return
    const { error } = await getSupabase().rpc('leave_group', { p_group_id: group.id })
    if (error) push(error.message, 'err')
    else {
      push('Ви вийшли з групи.')
      await reload()
    }
  }

  async function deleteGroup(group: GroupMeta) {
    if (!confirm(`Видалити групу «${group.name}» разом із її челенджами?`)) return
    const { error } = await getSupabase().from('groups').delete().eq('id', group.id)
    if (error) push(error.message, 'err')
    else {
      push('Групу видалено.')
      await reload()
    }
  }

  async function createChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !challengeGroup) return
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title') ?? '').trim()
    const goal = Number(form.get('goal'))
    const duration = Number(form.get('days'))
    if (!title || !(goal > 0) || !(duration > 0)) {
      push('Вкажіть назву, ціль та тривалість більше нуля.', 'err')
      return
    }
    const today = todayInKyiv()
    const { error } = await getSupabase().from('challenges').insert({
      user_id: user.id,
      group_id: challengeGroup.id,
      title,
      description: null,
      goal_type: 'custom',
      goal_value: goal,
      unit: String(form.get('unit') ?? '').trim() || null,
      start_date: today,
      end_date: addIsoDays(today, duration - 1),
      progress_value: 0,
    })
    if (error) push(error.message, 'err')
    else {
      setModal(null)
      setChallengeGroup(null)
      push('Челендж створено.')
      await reload()
    }
  }

  async function addChallengeTemplate(group: GroupMeta, template: (typeof BASE_CHALLENGES)[number]) {
    if (!user) return
    const today = todayInKyiv()
    const { error } = await getSupabase().from('challenges').insert({
      user_id: user.id, group_id: group.id, title: template.title,
      description: null, goal_type: template.goal_type, goal_value: template.goal_value,
      unit: template.unit, start_date: today, end_date: addIsoDays(today, 6), progress_value: 0,
    })
    if (error) push(error.message, 'err')
    else {
      push('Челендж додано.')
      await reload()
    }
  }

  async function react(groupId: string, member: SharedMember, kind: 'fire' | 'muscle' | 'clap') {
    if (!user || member.user_id === user.id) return
    const { error } = await getSupabase().from('reactions').insert({
      group_id: groupId,
      from_user_id: user.id,
      to_user_id: member.user_id,
      kind,
      target_date: todayInKyiv(),
    })
    if (error && !/duplicate|unique/i.test(error.message)) push(error.message, 'err')
    else if (error) push('Реакцію вже надіслано сьогодні.')
    else await reload()
  }

  function groupUrl(code: string) {
    return `${window.location.origin}/join/${encodeURIComponent(code)}`
  }

  async function copyInvite(code: string) {
    try {
      await navigator.clipboard.writeText(groupUrl(code))
      push('Посилання скопійовано.')
    } catch {
      push(`Посилання: ${groupUrl(code)}`, 'err')
    }
  }

  return (
    <div className="stack">
      <section className="card stack">
        <div className="row-between">
          <div><h2 className="text-lg font-semibold">Пари та команди</h2><p className="hint">Спільна підтримка з приватністю окремо для кожної групи.</p></div>
          <div className="row"><Button variant="secondary" onClick={() => { setJoinPreview(null); setModal('join') }}>Ввести код</Button><Button onClick={() => { setVisibility(EMPTY_VISIBILITY); setModal('create') }}><Plus size={16} /> Створити</Button></div>
        </div>
      </section>
      {loading ? <p className="hint">Завантажую групи…</p> : null}
      {!loading && groups.length === 0 ? <section className="card"><EmptyState icon={<Users size={22} />} title="Ви ще не в парі чи команді" text="Створіть нову групу або приєднайтеся за QR-кодом. Перед цим оберете, які дані можна показувати." /></section> : null}
      {groups.map((group) => {
        const dashboard = dashboards.find((item) => item.group_id === group.id)
        const owner = group.owner_id === user?.id
        return (
          <section className="card stack" key={group.id}>
            <div className="row-between">
              <div><h2 className="text-lg font-semibold">{group.name}</h2><p className="hint">{group.type === 'pair' ? 'Пара · до 2 учасників' : 'Команда'} · {dashboard?.members.length ?? 0} учасників</p></div>
              <div className="row"><Button variant="secondary" onClick={() => void openPrivacy(group)}><Shield size={16} /> Приватність</Button>{owner ? <Button variant="ghost" aria-label="Оновити код запрошення" onClick={() => void rotateInvite(group)}><RefreshCw size={16} /></Button> : null}</div>
            </div>
            {owner ? <div className="invite-panel">
              <div><strong>Код:</strong> {group.invite_code}<p className="hint break-all">{groupUrl(group.invite_code)}</p></div>
              <div className="qr-pad"><QRCodeSVG value={groupUrl(group.invite_code)} size={148} level="M" /></div>
              <div className="row"><Button variant="secondary" onClick={() => void copyInvite(group.invite_code)}><Copy size={16} /> Скопіювати посилання</Button><Button variant="ghost" onClick={() => void rotateInvite(group)}>Відкликати / оновити код</Button></div>
            </div> : null}
            <div className="grid-cards">
              {dashboard?.members.map((member) => <MemberCard key={member.user_id} member={member} self={member.user_id === user?.id} onReact={(kind) => void react(group.id, member, kind)} onRemove={() => void removeMember(group, member)} owner={owner} />)}
            </div>
            <div className="stack">
              <div className="row-between"><h3 className="font-semibold">Спільні челенджі</h3><Button variant="secondary" onClick={() => { setChallengeGroup(group); setModal('challenge') }}><Plus size={16} /> Створити</Button></div>
              {dashboard?.challenges.map((challenge) => <div className="row-between log-row" key={challenge.id}><div><strong>{challenge.title}</strong><p className="hint">{challenge.goal_value} {challenge.unit ?? 'ціль'} · {challenge.start_date}—{challenge.end_date}</p></div>{challenge.progress_value ? <span>{formatNumber(challenge.progress_value)}</span> : null}</div>)}
              <div className="row">{BASE_CHALLENGES.map((template) => <Button variant="ghost" key={template.goal_type} onClick={() => void addChallengeTemplate(group, template)}>+ {template.title}</Button>)}</div>
            </div>
            <Button variant="ghost" onClick={() => void leaveGroup(group)}><LogOut size={16} /> Вийти з групи</Button>
            {owner ? <Button variant="ghost" onClick={() => void deleteGroup(group)}><Trash2 size={16} /> Видалити групу</Button> : null}
          </section>
        )
      })}

      {modal === 'create' ? <Modal title="Створити групу" onClose={() => setModal(null)}><form className="stack" onSubmit={(event) => void createGroup(event)}>
        <TextField label="Назва групи" value={groupName} onChange={(event) => setGroupName(event.target.value)} required maxLength={80} />
        <label className="label">Тип групи<select className="input" value={groupType} onChange={(event) => setGroupType(event.target.value as 'pair' | 'team')}><option value="pair">Пара · максимум 2 учасники</option><option value="team">Команда · для 3+ учасників</option></select></label>
        <PrivacyChoices value={visibility} onChange={setVisibility} measurementTypes={measurementTypes} />
        <Button type="submit" disabled={pending}>{pending ? 'Створюю…' : 'Підтвердити приватність і створити'}</Button>
      </form></Modal> : null}

      {modal === 'join' ? <Modal title="Приєднатися до групи" onClose={() => { setModal(null); setJoinPreview(null) }}><form className="stack" onSubmit={(event) => void previewInvite(event)}>
        <TextField label="Код із запрошення" value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} placeholder="8 символів" minLength={8} maxLength={8} required />
        <Button type="submit" variant="secondary" disabled={pending}>Перевірити запрошення</Button>
        {joinPreview ? <div className="stack">
          <p className="banner">Група «{joinPreview.name}» · {joinPreview.type === 'pair' ? 'пара' : 'команда'} · учасників: {joinPreview.member_count}</p>
          {!joinPreview.can_join ? <p className="field-error">У парі вже 2 учасники.</p> : <>
            <p className="hint">Оберіть рівень видимості перед вступом. За замовчуванням ваші дані приховані.</p>
            <PrivacyChoices value={visibility} onChange={setVisibility} measurementTypes={measurementTypes} />
            <Button disabled={pending} onClick={() => void joinGroup()}>{pending ? 'Приєднуюсь…' : 'Підтвердити приватність і вступити'}</Button>
          </>}
        </div> : null}
      </form></Modal> : null}

      {modal === 'privacy' && activeGroup ? <Modal title={`Приватність · ${activeGroup.name}`} onClose={() => setModal(null)}><div className="stack"><PrivacyChoices value={visibility} onChange={setVisibility} measurementTypes={measurementTypes} /><Button disabled={pending} onClick={() => void saveGroupPrivacy()}>Зберегти для цієї групи</Button></div></Modal> : null}
      {modal === 'challenge' && challengeGroup ? <Modal title={`Новий челендж · ${challengeGroup.name}`} onClose={() => setModal(null)}><form className="stack" onSubmit={(event) => void createChallenge(event)}><TextField label="Назва" name="title" /><div className="stat-grid"><TextField label="Ціль" name="goal" inputMode="decimal" /><TextField label="Од." name="unit" placeholder="днів, км..." /><TextField label="Тривалість, днів" name="days" inputMode="numeric" defaultValue="7" /></div><Button type="submit">Створити челендж</Button></form></Modal> : null}
    </div>
  )
}

function PrivacyChoices({ value, onChange, measurementTypes }: {
  value: Visibility
  onChange: (value: Visibility) => void
  measurementTypes: Array<{ id: string; name: string }>
}) {
  function toggle(key: keyof Omit<Visibility, 'measurement_visibility'>, checked: boolean) {
    if (key === 'allow_all_hidden' && checked) {
      onChange({ ...EMPTY_VISIBILITY, measurement_visibility: {} })
      return
    }
    onChange({ ...value, [key]: checked, allow_all_hidden: checked ? false : value.allow_all_hidden })
  }
  return <div className="stack">
    <div className="row-between"><strong>Що можуть бачити учасники</strong><Button variant="ghost" onClick={() => onChange({ ...EMPTY_VISIBILITY, measurement_visibility: {} })}>Приховати все</Button></div>
    <Switch checked={value.exact_weight} label="Точна вага" onChange={(checked) => toggle('exact_weight', checked)} />
    <Switch checked={value.relative_weight_delta} label="Динаміка ваги за 7+ днів (−кг, без самої ваги)" onChange={(checked) => toggle('relative_weight_delta', checked)} />
    <Switch checked={value.measurements} label="Заміри тіла" onChange={(checked) => toggle('measurements', checked)} />
    {value.measurements ? <div className="nested-options">{measurementTypes.map((item) => <Switch key={item.id} checked={value.measurement_visibility[item.id] !== false} label={item.name} onChange={(checked) => onChange({ ...value, measurement_visibility: { ...value.measurement_visibility, [item.id]: checked } })} />)}</div> : null}
    <Switch checked={value.calories} label="Точні з’їдені калорії" onChange={(checked) => onChange({ ...value, calories: checked, calories_percent_only: checked ? false : value.calories_percent_only })} />
    <Switch checked={value.calories_percent_only} label="Лише відсоток від норми (без точних ккал)" onChange={(checked) => onChange({ ...value, calories_percent_only: checked, calories: checked ? false : value.calories })} />
    <Switch checked={value.macros} label="Білки, жири та вуглеводи" onChange={(checked) => toggle('macros', checked)} />
    <Switch checked={value.workouts} label="Тренування та спалені ккал" onChange={(checked) => onChange({ ...value, workouts: checked, workout_fact_only: checked ? false : value.workout_fact_only })} />
    <Switch checked={value.workout_fact_only} label="Лише факт і тривалість тренування (без ккал)" onChange={(checked) => onChange({ ...value, workout_fact_only: checked, workouts: checked ? false : value.workouts })} />
    <Switch checked={value.water} label="Вода" onChange={(checked) => toggle('water', checked)} />
    <Switch checked={value.weekly_balance} label="Тижневий баланс" onChange={(checked) => toggle('weekly_balance', checked)} />
    <Switch checked={value.allow_all_hidden} label="Залишатися в групі повністю закритим" onChange={(checked) => toggle('allow_all_hidden', checked)} />
    <p className="hint">Приватність окрема в кожній групі. Учасники завантажуються тільки через get_group_dashboard, який не повертає приховані поля.</p>
  </div>
}

function MemberCard({ member, self, owner, onReact, onRemove }: {
  member: SharedMember
  self: boolean
  owner: boolean
  onReact: (kind: 'fire' | 'muscle' | 'clap') => void
  onRemove: () => void
}) {
  const reactions = member.reactions_today ?? { fire: 0, muscle: 0, clap: 0 }
  return <article className="member-card stack">
    <div className="row-between"><div><h3 className="font-semibold">{member.name}{self ? ' · ви' : ''}</h3><p className="hint">{member.role === 'owner' ? 'Власник' : 'Учасник'}</p></div>{owner && member.role !== 'owner' ? <Button variant="ghost" aria-label={`Видалити ${member.name}`} onClick={onRemove}><Trash2 size={16} /></Button> : null}</div>
    {member.weight_kg != null ? <p>Вага: {formatNumber(member.weight_kg, 1)} кг</p> : null}
    {member.weight_delta_kg != null ? <p>Динаміка: {member.weight_delta_kg > 0 ? '+' : ''}{formatNumber(member.weight_delta_kg, 1)} кг</p> : null}
    {member.measurements?.map((measurement) => <p key={measurement.measurement_type_id}>{measurement.name}: {formatNumber(measurement.value, 1)} {measurement.unit}</p>)}
    {member.calories != null ? <p>З’їдено: {formatKcal(member.calories)} ккал</p> : null}
    {member.calories_percent != null ? <p>Від норми: {formatNumber(member.calories_percent, 1)}%</p> : null}
    {member.protein_g != null || member.fat_g != null || member.carbs_g != null ? <p>Б/Ж/В: {formatNumber(member.protein_g ?? 0, 1)} / {formatNumber(member.fat_g ?? 0, 1)} / {formatNumber(member.carbs_g ?? 0, 1)} г</p> : null}
    {member.workouts?.map((workout, index) => <p key={`${workout.name}-${index}`}>{workout.name} · {formatNumber(workout.duration_min)} хв · {formatKcal(workout.kcal_burned)} ккал</p>)}
    {member.workout_done ? <p>Тренування сьогодні ✓</p> : null}
    {member.water_ml != null ? <p>Вода: {formatNumber(member.water_ml)} мл</p> : null}
    {member.weekly_balance ? <p>Баланс за тиждень: {formatNumber(member.weekly_balance.net_kcal ?? member.weekly_balance.intake_percent ?? 0)} {member.weekly_balance.intake_percent != null ? '%' : 'ккал'}</p> : null}
    {member.streak_days != null ? <p>Серія: {formatNumber(member.streak_days)} дн. 🔥</p> : null}
    {!self ? <div className="row">
      <Button variant="ghost" aria-label="Вогник підтримки" onClick={() => onReact('fire')}>🔥 {reactions.fire}</Button>
      <Button variant="ghost" aria-label="М’яз підтримки" onClick={() => onReact('muscle')}>💪 {reactions.muscle}</Button>
      <Button variant="ghost" aria-label="Оплески підтримки" onClick={() => onReact('clap')}>👏 {reactions.clap}</Button>
    </div> : null}
  </article>
}
