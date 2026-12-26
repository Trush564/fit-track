export type Sex = 'female' | 'male'

export type ActivityLevel =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active'

export type Scenario = 'cut' | 'maintain' | 'recomp' | 'bulk'

export type ThemePreference = 'light' | 'dark' | 'system'

export type MacroInputMode = 'grams' | 'percent'

export type HomeCardId =
  | 'calories'
  | 'water'
  | 'weight'
  | 'workouts'
  | 'measurements'

export type AppSection = 'today' | 'diary' | 'progress' | 'groups' | 'profile'

export type Profile = {
  id: string
  name: string
  sex: Sex | null
  age: number | null
  heightCm: number | null
  currentWeightKg: number | null
  targetWeightKg: number | null
  activityLevel: ActivityLevel
  scenario: Scenario
  manualKcal: number | null
  manualProteinG: number | null
  manualFatG: number | null
  manualCarbsG: number | null
  bmr: number | null
  tdee: number | null
  countBurnedKcal: boolean
  macroInput: MacroInputMode
  theme: ThemePreference
  compactMode: boolean
  homeCardOrder: HomeCardId[]
  homeHiddenCards: HomeCardId[]
  pauseMode: boolean
  antiSlipKcal: number | null
  antiSlipFrom: string | null
  antiSlipUntil: string | null
}
