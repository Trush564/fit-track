export type FoodUnit = 'g' | 'ml' | 'piece' | 'portion'

export type Intensity = 'low' | 'moderate' | 'high'

export type CyclePhase = 'menstruation' | 'follicular' | 'ovulation' | 'luteal'

export type TagKind = 'flag' | 'number' | 'text'

export type FoodMeasure = {
  id: string
  name: string
  grams: number
}

export type MealType = {
  id: string
  name: string
  sortOrder: number
  isVisible: boolean
  isBuiltin: boolean
}

export type FoodItem = {
  id: string
  name: string
  brand: string | null
  barcode: string | null
  kcalPer100g: number
  proteinPer100g: number
  fatPer100g: number
  carbsPer100g: number
  isRecipe: boolean
  isTemplate: boolean
  defaultUnit: FoodUnit
  servingGrams: number | null
  measures: FoodMeasure[]
}

export type FoodLog = {
  id: string
  logDate: string
  mealTypeId: string
  foodItemId: string | null
  name: string
  grams: number
  portion: number | null
  unit: string
  kcal: number
  proteinG: number
  fatG: number
  carbsG: number
}

export type FoodLogInput = Omit<FoodLog, 'id'>

export type Favorite = {
  id: string
  foodItemId: string | null
  mealTypeId: string | null
  name: string
  portion: number
  unit: string
  grams: number
}

export type RecipeIngredient = {
  id: string
  recipeId: string
  foodItemId: string | null
  name: string
  grams: number
}

export type MealPlanItem = {
  id: string
  planDate: string
  mealTypeId: string
  foodItemId: string | null
  name: string
  grams: number
  portion: number | null
  unit: string
  kcal: number
  proteinG: number
  fatG: number
  carbsG: number
}

export type WorkoutType = {
  id: string
  name: string
  icon: string
  met: number | null
  kcalPerMin: number | null
  isBuiltin: boolean
}

export type Workout = {
  id: string
  logDate: string
  workoutTypeId: string
  durationMin: number
  intensity: Intensity
  kcalBurned: number
  note: string | null
}

export type MeasurementType = {
  id: string
  name: string
  unit: string
  targetValue: number | null
  sortOrder: number
  isHidden: boolean
  isBuiltin: boolean
}

export type MeasurementLog = {
  id: string
  logDate: string
  measurementTypeId: string
  value: number
}

export type WaterPreset = {
  id: string
  label: string
  amountMl: number
  sortOrder: number
}

export type DailyMetric = {
  logDate: string
  weightKg: number | null
  waterMl: number
  sleepHours: number | null
  energy: number | null
  mood: number | null
  cyclePhase: CyclePhase | null
  note: string | null
  customValues: Record<string, string | number | boolean>
}

export type CustomTag = {
  id: string
  name: string
  kind: TagKind
  unit: string | null
  sortOrder: number
  isVisible: boolean
}

export type Reminder = {
  id: string
  time: string
  days: number[]
  text: string
  enabled: boolean
}

export type ComposerSeed = {
  foodId?: string
  name?: string
  brand?: string
  barcode?: string
  kcalPer100g?: number
  proteinPer100g?: number
  fatPer100g?: number
  carbsPer100g?: number
  notFound?: boolean
}

export type QuickKind = 'food' | 'workout' | 'water' | 'weight'
