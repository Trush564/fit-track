import type {
  ActivityLevel,
  HomeCardId,
  Scenario,
  Sex,
  ThemePreference,
} from '../types/index.ts'

export const SEX_OPTIONS: Array<{ value: Sex; label: string }> = [
  { value: 'female', label: 'Жінка' },
  { value: 'male', label: 'Чоловік' },
]

export const ACTIVITY_OPTIONS: Array<{ value: ActivityLevel; label: string }> = [
  { value: 'sedentary', label: 'Сидячий' },
  { value: 'light', label: 'Легка' },
  { value: 'moderate', label: 'Помірна' },
  { value: 'active', label: 'Висока' },
  { value: 'very_active', label: 'Дуже висока' },
]

export const SCENARIO_OPTIONS: Array<{ value: Scenario; label: string; hint: string }> = [
  { value: 'cut', label: 'Схуднення', hint: 'Помірний дефіцит, близько 20% від TDEE' },
  { value: 'maintain', label: 'Підтримка', hint: 'Норма на рівні TDEE' },
  { value: 'recomp', label: 'Рекомпозиція', hint: 'Невеликий дефіцит, акцент на білок' },
  { value: 'bulk', label: 'Набір', hint: 'Невеликий профіцит, близько 10%' },
]

export const THEME_OPTIONS: Array<{ value: ThemePreference; label: string }> = [
  { value: 'light', label: 'Світла' },
  { value: 'dark', label: 'Темна' },
  { value: 'system', label: 'Як у системі' },
]

export const HOME_CARDS: Array<{ id: HomeCardId; label: string; description: string }> = [
  { id: 'calories', label: 'Калорії', description: 'Норма, з’їдене і залишок' },
  { id: 'water', label: 'Вода', description: 'Скільки випито за день' },
  { id: 'weight', label: 'Вага', description: 'Сьогоднішня і цільова вага' },
  { id: 'workouts', label: 'Тренування', description: 'Активність і спалені калорії' },
  { id: 'measurements', label: 'Заміри', description: 'Обхвати за сьогодні' },
]

export function scenarioLabel(scenario: Scenario): string {
  return SCENARIO_OPTIONS.find((item) => item.value === scenario)?.label ?? scenario
}

export function activityLabel(activity: ActivityLevel): string {
  return ACTIVITY_OPTIONS.find((item) => item.value === activity)?.label ?? activity
}
