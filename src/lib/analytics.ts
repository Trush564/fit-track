import type { Profile, Scenario } from '../types/index.ts'
import type { FoodLog, Workout } from '../types/tracking.ts'
import { addIsoDays, daysBetween } from '../utils/dates.ts'
import { dailyBudget } from './profile.ts'

export type DayBalance = {
  date: string
  intake: number
  burned: number
  target: number
  delta: number
  logged: boolean
}

export type WeekSummary = {
  days: DayBalance[]
  avgIntake: number
  avgBurned: number
  avgTarget: number
  meanDelta: number
  loggedDays: number
}

function average(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

export function buildWeek(input: {
  today: string
  profile: Profile
  logs: FoodLog[]
  workouts: Workout[]
}): WeekSummary {
  const days: DayBalance[] = []
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = addIsoDays(input.today, -offset)
    const dayLogs = input.logs.filter((log) => log.logDate === date)
    const dayWorkouts = input.workouts.filter((workout) => workout.logDate === date)
    const intake = dayLogs.reduce((sum, log) => sum + log.kcal, 0)
    const burned = dayWorkouts.reduce((sum, workout) => sum + workout.kcalBurned, 0)
    const target = dailyBudget(input.profile, date, burned) ?? 0
    days.push({
      date,
      intake,
      burned,
      target,
      delta: intake - target,
      logged: dayLogs.length > 0,
    })
  }

  const completedDays = days.filter((day) => day.logged)
  return {
    days,
    avgIntake: average(completedDays.map((day) => day.intake)),
    avgBurned: average(completedDays.map((day) => day.burned)),
    avgTarget: average(completedDays.map((day) => day.target)),
    meanDelta: average(completedDays.map((day) => day.delta)),
    loggedDays: completedDays.length,
  }
}

export function stallSuggestion(input: {
  today: string
  scenario: Scenario
  baseKcal: number | null
  weights: Array<{ date: string; weightKg: number }>
}): { message: string; nextKcal: number; deltaKcal: number } | null {
  if (input.baseKcal == null) return null
  if (input.scenario === 'maintain') return null

  const start = addIsoDays(input.today, -27)
  const points = input.weights
    .filter((point) => point.date >= start && point.date <= input.today)
    .sort((a, b) => a.date.localeCompare(b.date))

  if (points.length < 3) return null
  const span = daysBetween(points[0].date, points[points.length - 1].date)
  if (span < 14) return null
  if (points[points.length - 1].date < addIsoDays(input.today, -6)) return null

  const early = points.filter((point) => point.date <= addIsoDays(points[0].date, 6))
  const late = points.filter((point) => point.date >= addIsoDays(input.today, -6))
  if (early.length === 0 || late.length === 0) return null
  const earlyAvg = average(early.map((point) => point.weightKg))
  const lateAvg = average(late.map((point) => point.weightKg))
  if (Math.abs(lateAvg - earlyAvg) >= 0.3) return null

  const deltaKcal = input.scenario === 'bulk' ? 120 : -120
  const nextKcal = Math.min(8000, Math.max(800, Math.round(input.baseKcal + deltaKcal)))
  if (nextKcal === Math.round(input.baseKcal)) return null

  const direction =
    input.scenario === 'bulk'
      ? 'для набору можна м’яко додати близько 120 ккал'
      : 'для руху ваги можна м’яко зменшити норму приблизно на 120 ккал'
  const message = `За останні ${span} днів вага майже стоїть на місці (близько ${lateAvg.toFixed(1).replace('.', ',')} кг). ${direction[0].toUpperCase()}${direction.slice(1)} — орієнтир ${nextKcal} ккал. Це лише пропозиція, не вимога.`

  return { message, nextKcal, deltaKcal }
}
