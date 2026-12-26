import type { ActivityLevel, Scenario, Sex } from '../types/index.ts'

export type MacroTargets = {
  calories: number
  proteinG: number
  fatG: number
  carbsG: number
}

export type WeightPoint = {
  date: string
  weightKg: number
}

export type RollingWeightPoint = {
  date: string
  averageKg: number
}

export type AntiSlipInput = {
  targetCalories: number
  consumedCalories: number
  /** На скільки наступних днів розкласти надлишок. Типово 6 — решта тижня. */
  daysLeft?: number
  /** Якщо передано і він нижчий за ціль, денна ціль не опускається нижче BMR. */
  bmr?: number
}

export type AntiSlipResult = {
  surplus: number
  adjustedDailyTarget: number
  appliedReduction: number
  capped: boolean
}

const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
}

const SCENARIO_FACTOR: Record<Scenario, number> = {
  cut: 0.8,
  recomp: 0.9,
  maintain: 1,
  bulk: 1.1,
}

const PROTEIN_G_PER_KG: Record<Scenario, number> = {
  cut: 2,
  recomp: 1.8,
  maintain: 1.6,
  bulk: 1.8,
}

const FAT_G_PER_KG: Record<Scenario, number> = {
  cut: 0.8,
  recomp: 0.8,
  maintain: 1,
  bulk: 1,
}

const MAX_DAILY_REDUCTION_RATIO = 0.15
const MAX_DAILY_REDUCTION_KCAL = 400
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function assertPositive(label: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} має бути додатним числом`)
  }
}

function assertNonNegative(label: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} має бути невід’ємним числом`)
  }
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function activityFactor(activity: ActivityLevel): number {
  const factor = ACTIVITY_FACTOR[activity]
  if (factor === undefined) {
    throw new Error('Невідомий рівень активності')
  }
  return factor
}

/** Mifflin–St Jeor, ккал/добу. */
export function bmrMifflinStJeor(input: {
  sex: Sex
  age: number
  heightCm: number
  weightKg: number
}): number {
  if (input.sex !== 'female' && input.sex !== 'male') {
    throw new Error('Стать має бути female або male')
  }
  assertPositive('Вік', input.age)
  assertPositive('Зріст', input.heightCm)
  assertPositive('Вага', input.weightKg)

  const base = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age
  const bmr = input.sex === 'male' ? base + 5 : base - 161
  return Math.round(bmr)
}

export function tdee(bmr: number, activity: ActivityLevel): number {
  assertPositive('BMR', bmr)
  return Math.round(bmr * activityFactor(activity))
}

export function targetCalories(tdeeKcal: number, scenario: Scenario): number {
  assertPositive('TDEE', tdeeKcal)
  const factor = SCENARIO_FACTOR[scenario]
  if (factor === undefined) {
    throw new Error('Невідомий сценарій')
  }
  return Math.round(tdeeKcal * factor)
}

/**
 * Білки й жири — від ваги та сценарію, вуглеводи — з решти калорій.
 * Грамовки округлені, тож сума ккал може відрізнятися від цілі на кілька одиниць.
 */
export function targetMacros(input: {
  calories: number
  weightKg: number
  scenario: Scenario
}): MacroTargets {
  assertPositive('Цільові калорії', input.calories)
  assertPositive('Вага', input.weightKg)
  if (PROTEIN_G_PER_KG[input.scenario] === undefined) {
    throw new Error('Невідомий сценарій')
  }

  const calories = Math.round(input.calories)
  let proteinG = Math.round(input.weightKg * PROTEIN_G_PER_KG[input.scenario])
  let fatG = Math.round(input.weightKg * FAT_G_PER_KG[input.scenario])

  if (proteinG * 4 + fatG * 9 > calories) {
    if (proteinG * 4 > calories) {
      proteinG = Math.floor(calories / 4)
      fatG = 0
    } else {
      fatG = Math.floor((calories - proteinG * 4) / 9)
    }
  }

  const carbsG = Math.max(
    0,
    Math.round((calories - proteinG * 4 - fatG * 9) / 4),
  )

  return { calories, proteinG, fatG, carbsG }
}

/** ккал = MET × вага (кг) × тривалість (год). */
export function caloriesFromMet(input: {
  met: number
  weightKg: number
  durationMin: number
}): number {
  assertPositive('MET', input.met)
  assertPositive('Вага', input.weightKg)
  assertPositive('Тривалість', input.durationMin)
  return Math.round(input.met * input.weightKg * (input.durationMin / 60))
}

function parseIsoDate(date: string): number {
  if (!DATE_PATTERN.test(date)) {
    throw new Error('Дата має бути у форматі YYYY-MM-DD')
  }
  const [year, month, day] = date.split('-').map(Number)
  const utc = Date.UTC(year, month - 1, day)
  const parsed = new Date(utc)
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error('Некоректна дата')
  }
  return utc
}

/**
 * Ковзне середнє ваги за календарне вікно (типово 7 днів, включно з поточним).
 * Кілька записів за одну дату спочатку усереднюються в одну точку.
 */
export function rollingAverageWeight(
  points: WeightPoint[],
  windowDays = 7,
): RollingWeightPoint[] {
  if (!Number.isInteger(windowDays) || windowDays < 1) {
    throw new Error('Вікно має бути цілим числом від 1')
  }

  const byDate = new Map<string, { sum: number; count: number }>()
  for (const point of points) {
    parseIsoDate(point.date)
    assertPositive('Вага', point.weightKg)
    const bucket = byDate.get(point.date) ?? { sum: 0, count: 0 }
    bucket.sum += point.weightKg
    bucket.count += 1
    byDate.set(point.date, bucket)
  }

  const daily = [...byDate.entries()]
    .map(([date, bucket]) => ({
      date,
      time: parseIsoDate(date),
      weightKg: bucket.sum / bucket.count,
    }))
    .sort((a, b) => a.time - b.time)

  const windowMs = (windowDays - 1) * 86_400_000

  return daily.map((point) => {
    const start = point.time - windowMs
    const window = daily.filter((item) => item.time >= start && item.time <= point.time)
    const average =
      window.reduce((sum, item) => sum + item.weightKg, 0) / window.length
    return { date: point.date, averageKg: roundTo(average, 1) }
  })
}

/**
 * Анти-зрив: надлишок калорій не зрізається повністю наступного дня.
 * Він ділиться на daysLeft, але денне зниження не більше 15% цілі і не більше 400 ккал.
 * Дефіцит ціль не підвищує.
 */
export function antiSlipRecalc(input: AntiSlipInput): AntiSlipResult {
  assertPositive('Цільові калорії', input.targetCalories)
  assertNonNegative('Спожиті калорії', input.consumedCalories)
  if (input.bmr !== undefined) {
    assertPositive('BMR', input.bmr)
  }

  const daysLeft = input.daysLeft ?? 6
  if (!Number.isInteger(daysLeft) || daysLeft < 1) {
    throw new Error('daysLeft має бути цілим числом від 1')
  }

  const target = Math.round(input.targetCalories)
  const surplus = Math.round(input.consumedCalories - target)

  if (surplus <= 0) {
    return {
      surplus,
      adjustedDailyTarget: target,
      appliedReduction: 0,
      capped: false,
    }
  }

  const cap = Math.min(target * MAX_DAILY_REDUCTION_RATIO, MAX_DAILY_REDUCTION_KCAL)
  const rawReduction = surplus / daysLeft
  let appliedReduction = Math.min(rawReduction, cap)
  let adjusted = target - appliedReduction
  let capped = rawReduction > cap + 1e-9

  if (input.bmr !== undefined && input.bmr < target && adjusted < input.bmr) {
    adjusted = input.bmr
    appliedReduction = target - adjusted
    capped = true
  }

  return {
    surplus,
    adjustedDailyTarget: Math.round(adjusted),
    appliedReduction: Math.round(appliedReduction),
    capped,
  }
}
