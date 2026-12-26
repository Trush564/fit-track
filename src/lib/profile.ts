import type {
  ActivityLevel,
  HomeCardId,
  MacroInputMode,
  Profile,
  Scenario,
  Sex,
  ThemePreference,
} from '../types/index.ts'
import { bmrMifflinStJeor, targetCalories, targetMacros, tdee } from '../utils/formulas.ts'
import type { MacroTargets } from '../utils/formulas.ts'
import { addIsoDays } from '../utils/dates.ts'
import { parseDecimal } from '../utils/numbers.ts'
import { HOME_CARDS } from './labels.ts'

const HOME_CARD_IDS = HOME_CARDS.map((card) => card.id)

export type BodyDraft = {
  name: string
  sex: Sex | ''
  age: string
  heightCm: string
  currentWeightKg: string
  targetWeightKg: string
  activityLevel: ActivityLevel
  scenario: Scenario
}

export type BodyInput = {
  name: string
  sex: Sex
  age: number
  heightCm: number
  currentWeightKg: number
  targetWeightKg: number
  activityLevel: ActivityLevel
  scenario: Scenario
}

export type TargetsDraft = {
  manualKcal: string
  macroInput: MacroInputMode
  protein: string
  fat: string
  carbs: string
}

export type Metabolism = {
  bmr: number
  tdee: number
  calories: number
  macros: MacroTargets
}

type ProfileRow = {
  id: string
  name: string | null
  sex: Sex | null
  age: number | null
  height_cm: number | string | null
  current_weight_kg: number | string | null
  target_weight_kg: number | string | null
  activity_level: ActivityLevel
  scenario: Scenario
  manual_kcal: number | null
  manual_protein_g: number | string | null
  manual_fat_g: number | string | null
  manual_carbs_g: number | string | null
  bmr: number | null
  tdee: number | null
  count_burned_kcal: boolean
  macro_input: MacroInputMode
  theme: ThemePreference
  compact_mode: boolean
  home_card_order: unknown
  home_hidden_cards: unknown
  pause_mode: boolean
  anti_slip_kcal: number | null
  anti_slip_from: string | null
  anti_slip_until: string | null
}

function asNumber(value: number | string | null | undefined): number | null {
  if (value == null || value === '') return null
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : null
}

function isHomeCard(value: unknown): value is HomeCardId {
  return typeof value === 'string' && HOME_CARD_IDS.includes(value as HomeCardId)
}

export function normalizeCardOrder(value: unknown): HomeCardId[] {
  const incoming = Array.isArray(value) ? value.filter(isHomeCard) : []
  const unique = incoming.filter((id, index) => incoming.indexOf(id) === index)
  const missing = HOME_CARD_IDS.filter((id) => !unique.includes(id))
  return [...unique, ...missing]
}

export function normalizeHiddenCards(value: unknown): HomeCardId[] {
  if (!Array.isArray(value)) return []
  return value.filter(isHomeCard).filter((id, index, list) => list.indexOf(id) === index)
}

export function mapProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    name: row.name ?? '',
    sex: row.sex,
    age: row.age,
    heightCm: asNumber(row.height_cm),
    currentWeightKg: asNumber(row.current_weight_kg),
    targetWeightKg: asNumber(row.target_weight_kg),
    activityLevel: row.activity_level,
    scenario: row.scenario,
    manualKcal: row.manual_kcal,
    manualProteinG: asNumber(row.manual_protein_g),
    manualFatG: asNumber(row.manual_fat_g),
    manualCarbsG: asNumber(row.manual_carbs_g),
    bmr: row.bmr,
    tdee: row.tdee,
    countBurnedKcal: row.count_burned_kcal,
    macroInput: row.macro_input === 'percent' ? 'percent' : 'grams',
    theme: row.theme,
    compactMode: row.compact_mode,
    homeCardOrder: normalizeCardOrder(row.home_card_order),
    homeHiddenCards: normalizeHiddenCards(row.home_hidden_cards),
    pauseMode: row.pause_mode,
    antiSlipKcal: row.anti_slip_kcal,
    antiSlipFrom: row.anti_slip_from,
    antiSlipUntil: row.anti_slip_until,
  }
}

const PROFILE_COLUMNS =
  'id, name, sex, age, height_cm, current_weight_kg, target_weight_kg, activity_level, scenario, manual_kcal, manual_protein_g, manual_fat_g, manual_carbs_g, bmr, tdee, count_burned_kcal, macro_input, theme, compact_mode, home_card_order, home_hidden_cards, pause_mode, anti_slip_kcal, anti_slip_from, anti_slip_until'

export function profileSelect(): string {
  return PROFILE_COLUMNS
}

export function isProfileReady(profile: Profile): boolean {
  return Boolean(
    profile.name.trim() &&
      profile.sex &&
      profile.age &&
      profile.heightCm &&
      profile.currentWeightKg &&
      profile.targetWeightKg,
  )
}

export function metabolismFromBody(input: {
  sex: Sex
  age: number
  heightCm: number
  weightKg: number
  activityLevel: ActivityLevel
  scenario: Scenario
}): Metabolism {
  const bmr = bmrMifflinStJeor({
    sex: input.sex,
    age: input.age,
    heightCm: input.heightCm,
    weightKg: input.weightKg,
  })
  const maintenance = tdee(bmr, input.activityLevel)
  const calories = targetCalories(maintenance, input.scenario)
  const macros = targetMacros({
    calories,
    weightKg: input.weightKg,
    scenario: input.scenario,
  })
  return { bmr, tdee: maintenance, calories, macros }
}

export function profileMetabolism(profile: Profile): Metabolism | null {
  if (!profile.sex || !profile.age || !profile.heightCm || !profile.currentWeightKg) {
    return null
  }
  return metabolismFromBody({
    sex: profile.sex,
    age: profile.age,
    heightCm: profile.heightCm,
    weightKg: profile.currentWeightKg,
    activityLevel: profile.activityLevel,
    scenario: profile.scenario,
  })
}

export function activeAntiSlip(profile: Profile, today: string): number | null {
  if (
    profile.antiSlipKcal == null ||
    !profile.antiSlipFrom ||
    !profile.antiSlipUntil ||
    profile.antiSlipFrom > today ||
    profile.antiSlipUntil < today
  ) {
    return null
  }
  return profile.antiSlipKcal
}

export function baseCalorieTarget(profile: Profile, today: string): number | null {
  const adjusted = activeAntiSlip(profile, today)
  if (adjusted != null) return adjusted
  if (profile.manualKcal != null) return profile.manualKcal
  return profileMetabolism(profile)?.calories ?? null
}

export function plannedMacros(profile: Profile): MacroTargets | null {
  const metabolism = profileMetabolism(profile)
  if (!metabolism || !profile.currentWeightKg) return null

  const calories = profile.manualKcal ?? metabolism.calories
  const hasManualMacros =
    profile.manualProteinG != null &&
    profile.manualFatG != null &&
    profile.manualCarbsG != null

  if (hasManualMacros) {
    return {
      calories,
      proteinG: profile.manualProteinG ?? 0,
      fatG: profile.manualFatG ?? 0,
      carbsG: profile.manualCarbsG ?? 0,
    }
  }

  if (profile.manualKcal != null && profile.manualKcal !== metabolism.calories) {
    return targetMacros({
      calories: profile.manualKcal,
      weightKg: profile.currentWeightKg,
      scenario: profile.scenario,
    })
  }

  return { ...metabolism.macros, calories }
}

export function dailyBudget(profile: Profile, today: string, burnedKcal: number): number | null {
  const base = baseCalorieTarget(profile, today)
  if (base == null) return null
  return profile.countBurnedKcal ? base + Math.round(burnedKcal) : base
}

export function bodyDraftFromProfile(profile: Profile): BodyDraft {
  return {
    name: profile.name,
    sex: profile.sex ?? '',
    age: profile.age == null ? '' : String(profile.age),
    heightCm: profile.heightCm == null ? '' : String(profile.heightCm),
    currentWeightKg: profile.currentWeightKg == null ? '' : String(profile.currentWeightKg),
    targetWeightKg: profile.targetWeightKg == null ? '' : String(profile.targetWeightKg),
    activityLevel: profile.activityLevel,
    scenario: profile.scenario,
  }
}

export function parseBodyDraft(
  draft: BodyDraft,
): { ok: true; value: BodyInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const name = draft.name.trim()
  if (name.length < 2) errors.name = 'Вкажіть ім’я, щонайменше 2 літери.'
  if (name.length > 80) errors.name = 'Ім’я має бути до 80 символів.'
  if (draft.sex !== 'female' && draft.sex !== 'male') errors.sex = 'Оберіть стать.'

  const age = parseDecimal(draft.age)
  if (age == null || !Number.isInteger(age)) errors.age = 'Вік має бути цілим числом.'
  else if (age < 13 || age > 120) errors.age = 'Вік від 13 до 120 років.'

  const heightCm = parseDecimal(draft.heightCm)
  if (heightCm == null) errors.heightCm = 'Вкажіть зріст у сантиметрах.'
  else if (heightCm < 100 || heightCm > 250) errors.heightCm = 'Зріст від 100 до 250 см.'

  const currentWeightKg = parseDecimal(draft.currentWeightKg)
  if (currentWeightKg == null) errors.currentWeightKg = 'Вкажіть поточну вагу.'
  else if (currentWeightKg < 30 || currentWeightKg > 400) {
    errors.currentWeightKg = 'Вага від 30 до 400 кг.'
  }

  const targetWeightKg = parseDecimal(draft.targetWeightKg)
  if (targetWeightKg == null) errors.targetWeightKg = 'Вкажіть цільову вагу.'
  else if (targetWeightKg < 30 || targetWeightKg > 400) {
    errors.targetWeightKg = 'Цільова вага від 30 до 400 кг.'
  }

  if (Object.keys(errors).length > 0 || age == null || heightCm == null || currentWeightKg == null || targetWeightKg == null || (draft.sex !== 'female' && draft.sex !== 'male')) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    value: {
      name,
      sex: draft.sex,
      age,
      heightCm: Math.round(heightCm * 10) / 10,
      currentWeightKg: Math.round(currentWeightKg * 100) / 100,
      targetWeightKg: Math.round(targetWeightKg * 100) / 100,
      activityLevel: draft.activityLevel,
      scenario: draft.scenario,
    },
  }
}

export function goalHint(input: BodyInput): string | null {
  if (input.scenario === 'cut' && input.targetWeightKg >= input.currentWeightKg) {
    return 'Для схуднення ціль зазвичай нижча за поточну вагу. Зберегти все одно можна.'
  }
  if (input.scenario === 'bulk' && input.targetWeightKg <= input.currentWeightKg) {
    return 'Для набору ціль зазвичай вища за поточну вагу. Зберегти все одно можна.'
  }
  return null
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

export function macrosToPercent(
  kcal: number,
  proteinG: number,
  fatG: number,
  carbsG: number,
): { protein: number; fat: number; carbs: number } {
  if (kcal <= 0) return { protein: 0, fat: 0, carbs: 0 }
  return {
    protein: round1((proteinG * 4 * 100) / kcal),
    fat: round1((fatG * 9 * 100) / kcal),
    carbs: round1((carbsG * 4 * 100) / kcal),
  }
}

export function targetsDraftFromProfile(profile: Profile): TargetsDraft {
  const kcal = profile.manualKcal
  const protein = profile.manualProteinG
  const fat = profile.manualFatG
  const carbs = profile.manualCarbsG

  if (profile.macroInput === 'percent' && kcal && protein != null && fat != null && carbs != null) {
    const shares = macrosToPercent(kcal, protein, fat, carbs)
    return {
      manualKcal: String(kcal),
      macroInput: 'percent',
      protein: String(shares.protein),
      fat: String(shares.fat),
      carbs: String(shares.carbs),
    }
  }

  return {
    manualKcal: kcal == null ? '' : String(kcal),
    macroInput: profile.macroInput,
    protein: protein == null ? '' : String(protein),
    fat: fat == null ? '' : String(fat),
    carbs: carbs == null ? '' : String(carbs),
  }
}

export type ManualTargets = {
  manualKcal: number | null
  manualProteinG: number | null
  manualFatG: number | null
  manualCarbsG: number | null
  macroInput: MacroInputMode
}

export function parseTargetsDraft(
  draft: TargetsDraft,
): { ok: true; value: ManualTargets } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const kcalEmpty = draft.manualKcal.trim() === ''
  const macroEmpty = [draft.protein, draft.fat, draft.carbs].every((item) => item.trim() === '')
  const macroPartial = [draft.protein, draft.fat, draft.carbs].some((item) => item.trim() !== '')

  if (kcalEmpty && macroEmpty) {
    return {
      ok: true,
      value: {
        manualKcal: null,
        manualProteinG: null,
        manualFatG: null,
        manualCarbsG: null,
        macroInput: draft.macroInput,
      },
    }
  }

  const kcal = parseDecimal(draft.manualKcal)
  if (kcal == null || !Number.isInteger(kcal)) errors.manualKcal = 'Калорії мають бути цілим числом.'
  else if (kcal < 800 || kcal > 8000) errors.manualKcal = 'Норма від 800 до 8000 ккал.'

  if (macroPartial && macroEmpty === false && [draft.protein, draft.fat, draft.carbs].some((item) => item.trim() === '')) {
    errors.macros = 'Заповніть білки, жири і вуглеводи разом або очистіть усі три поля.'
  }

  if (!macroPartial) {
    if (Object.keys(errors).length > 0 || kcal == null) return { ok: false, errors }
    return {
      ok: true,
      value: {
        manualKcal: kcal,
        manualProteinG: null,
        manualFatG: null,
        manualCarbsG: null,
        macroInput: draft.macroInput,
      },
    }
  }

  const protein = parseDecimal(draft.protein)
  const fat = parseDecimal(draft.fat)
  const carbs = parseDecimal(draft.carbs)
  if (protein == null || protein < 0) errors.protein = 'Вкажіть білки.'
  if (fat == null || fat < 0) errors.fat = 'Вкажіть жири.'
  if (carbs == null || carbs < 0) errors.carbs = 'Вкажіть вуглеводи.'

  if (draft.macroInput === 'percent') {
    const sum = (protein ?? 0) + (fat ?? 0) + (carbs ?? 0)
    if (protein != null && (protein > 100 || protein < 0)) errors.protein = 'Частка від 0 до 100%.'
    if (fat != null && (fat > 100 || fat < 0)) errors.fat = 'Частка від 0 до 100%.'
    if (carbs != null && (carbs > 100 || carbs < 0)) errors.carbs = 'Частка від 0 до 100%.'
    if (Math.abs(sum - 100) > 0.6) errors.macros = 'Частки білків, жирів і вуглеводів мають давати 100%.'
  }

  if (Object.keys(errors).length > 0 || kcal == null || protein == null || fat == null || carbs == null) {
    return { ok: false, errors }
  }

  const grams =
    draft.macroInput === 'percent'
      ? {
          proteinG: Math.round((kcal * protein) / 100 / 4),
          fatG: Math.round((kcal * fat) / 100 / 9),
          carbsG: Math.round((kcal * carbs) / 100 / 4),
        }
      : {
          proteinG: round1(protein),
          fatG: round1(fat),
          carbsG: round1(carbs),
        }

  const macroKcal = grams.proteinG * 4 + grams.fatG * 9 + grams.carbsG * 4
  if (macroKcal > kcal + 40) {
    errors.macros = 'З білків, жирів і вуглеводів виходить більше калорій, ніж у нормі.'
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors }

  return {
    ok: true,
    value: {
      manualKcal: kcal,
      manualProteinG: grams.proteinG,
      manualFatG: grams.fatG,
      manualCarbsG: grams.carbsG,
      macroInput: draft.macroInput,
    },
  }
}

export function profilePatchToRow(patch: Partial<Profile>): Record<string, unknown> {
  const row: Record<string, unknown> = {}
  if ('name' in patch) row.name = patch.name
  if ('sex' in patch) row.sex = patch.sex
  if ('age' in patch) row.age = patch.age
  if ('heightCm' in patch) row.height_cm = patch.heightCm
  if ('currentWeightKg' in patch) row.current_weight_kg = patch.currentWeightKg
  if ('targetWeightKg' in patch) row.target_weight_kg = patch.targetWeightKg
  if ('activityLevel' in patch) row.activity_level = patch.activityLevel
  if ('scenario' in patch) row.scenario = patch.scenario
  if ('manualKcal' in patch) row.manual_kcal = patch.manualKcal
  if ('manualProteinG' in patch) row.manual_protein_g = patch.manualProteinG
  if ('manualFatG' in patch) row.manual_fat_g = patch.manualFatG
  if ('manualCarbsG' in patch) row.manual_carbs_g = patch.manualCarbsG
  if ('bmr' in patch) row.bmr = patch.bmr
  if ('tdee' in patch) row.tdee = patch.tdee
  if ('countBurnedKcal' in patch) row.count_burned_kcal = patch.countBurnedKcal
  if ('macroInput' in patch) row.macro_input = patch.macroInput
  if ('theme' in patch) row.theme = patch.theme
  if ('compactMode' in patch) row.compact_mode = patch.compactMode
  if ('homeCardOrder' in patch) row.home_card_order = patch.homeCardOrder
  if ('homeHiddenCards' in patch) row.home_hidden_cards = patch.homeHiddenCards
  if ('pauseMode' in patch) row.pause_mode = patch.pauseMode
  if ('antiSlipKcal' in patch) row.anti_slip_kcal = patch.antiSlipKcal
  if ('antiSlipFrom' in patch) row.anti_slip_from = patch.antiSlipFrom
  if ('antiSlipUntil' in patch) row.anti_slip_until = patch.antiSlipUntil
  return row
}

export function antiSlipWindow(today: string, days: number): { from: string; until: string } {
  return {
    from: addIsoDays(today, 1),
    until: addIsoDays(today, days),
  }
}

export function schemaErrorMessage(message: string): string {
  if (/count_burned_kcal|macro_input|home_hidden_cards|anti_slip|bmr|tdee/.test(message)) {
    return 'У базі ще немає нових колонок профілю. Виконайте файл supabase/profile_settings.sql в SQL Editor.'
  }
  if (/handle_new_user|profiles|schema cache|PGRST116|0 rows/.test(message)) {
    return 'Профіль не знайдено. Виконайте supabase/schema.sql в SQL Editor і увійдіть знову.'
  }
  return 'Не вдалося прочитати профіль. Перевірте схему Supabase і політики RLS.'
}

export function visibleHomeCards(profile: Profile): HomeCardId[] {
  return profile.homeCardOrder.filter((id) => !profile.homeHiddenCards.includes(id))
}
