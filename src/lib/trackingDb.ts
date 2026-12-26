import type {
  CustomTag,
  DailyMetric,
  Favorite,
  FoodItem,
  FoodLog,
  FoodLogInput,
  FoodMeasure,
  FoodUnit,
  Intensity,
  MealPlanItem,
  MealType,
  MeasurementLog,
  MeasurementType,
  RecipeIngredient,
  Reminder,
  TagKind,
  WaterPreset,
  Workout,
  WorkoutType,
} from '../types/tracking.ts'
import { addIsoDays, maxIso, minIso, todayInKyiv } from '../utils/dates.ts'
import { barcodeColumnExists, extrasAreRemote, readBag, rememberBarcode, writeBag } from './extras.ts'
import { newId } from './nutrition.ts'
import { cachedMetric, isNetworkError, queueOfflineWrite } from './offlineQueue.ts'
import { getSupabase } from './supabase.ts'

type Row = Record<string, unknown>

function num(value: unknown, fallback = 0): number {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : fallback
}

function numOrNull(value: unknown): number | null {
  if (value == null || value === '') return null
  const number = num(value, Number.NaN)
  return Number.isFinite(number) ? number : null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function must<T>(error: { message: string } | null, data: T): T {
  if (error) throw new Error(error.message)
  return data
}

function measuresOf(value: unknown): FoodMeasure[] {
  if (!Array.isArray(value)) return []
  const measures: FoodMeasure[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as Row
    const name = text(row.name).trim()
    const grams = numOrNull(row.grams)
    if (!name || grams == null || grams <= 0) continue
    measures.push({ id: text(row.id) || name, name, grams })
  }
  return measures
}

function daysOf(value: unknown): number[] {
  if (!Array.isArray(value)) return [1, 2, 3, 4, 5, 6, 7]
  const days = value.map((day) => Number(day)).filter((day) => day >= 1 && day <= 7)
  return days.length > 0 ? days : [1, 2, 3, 4, 5, 6, 7]
}

function customValues(value: unknown): DailyMetric['customValues'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: DailyMetric['customValues'] = {}
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
      result[key] = item
    }
  }
  return result
}

function mapMeal(row: Row): MealType {
  return {
    id: text(row.id),
    name: text(row.name),
    sortOrder: num(row.sort_order),
    isVisible: Boolean(row.is_visible),
    isBuiltin: Boolean(row.is_builtin),
  }
}

function mapFood(row: Row, barcode: string | null): FoodItem {
  const unit = text(row.default_unit)
  const defaultUnit: FoodUnit =
    unit === 'ml' || unit === 'piece' || unit === 'portion' ? unit : 'g'
  return {
    id: text(row.id),
    name: text(row.name),
    brand: text(row.brand) || null,
    barcode,
    kcalPer100g: num(row.kcal_per_100g),
    proteinPer100g: num(row.protein_per_100g),
    fatPer100g: num(row.fat_per_100g),
    carbsPer100g: num(row.carbs_per_100g),
    isRecipe: Boolean(row.is_recipe),
    isTemplate: Boolean(row.is_template),
    defaultUnit,
    servingGrams: numOrNull(row.serving_grams),
    measures: measuresOf(row.measures),
  }
}

function mapLog(row: Row): FoodLog {
  return {
    id: text(row.id),
    logDate: text(row.log_date),
    mealTypeId: text(row.meal_type_id),
    foodItemId: row.food_item_id == null ? null : text(row.food_item_id),
    name: text(row.name),
    grams: num(row.grams),
    portion: numOrNull(row.portion),
    unit: text(row.unit) || 'g',
    kcal: num(row.kcal),
    proteinG: num(row.protein_g),
    fatG: num(row.fat_g),
    carbsG: num(row.carbs_g),
  }
}

function mapFavorite(row: Row): Favorite {
  return {
    id: text(row.id),
    foodItemId: row.food_item_id == null ? null : text(row.food_item_id),
    mealTypeId: row.meal_type_id == null ? null : text(row.meal_type_id),
    name: text(row.name),
    portion: num(row.portion),
    unit: text(row.unit) || 'g',
    grams: num(row.grams),
  }
}

function mapIngredient(row: Row): RecipeIngredient {
  return {
    id: text(row.id),
    recipeId: text(row.recipe_id),
    foodItemId: row.food_item_id == null ? null : text(row.food_item_id),
    name: text(row.name),
    grams: num(row.grams),
  }
}

function mapPlan(row: Row): MealPlanItem {
  return {
    id: text(row.id),
    planDate: text(row.plan_date),
    mealTypeId: text(row.meal_type_id),
    foodItemId: row.food_item_id == null ? null : text(row.food_item_id),
    name: text(row.name),
    grams: num(row.grams),
    portion: numOrNull(row.portion),
    unit: text(row.unit) || 'g',
    kcal: num(row.kcal),
    proteinG: num(row.protein_g),
    fatG: num(row.fat_g),
    carbsG: num(row.carbs_g),
  }
}

function mapWorkoutType(row: Row): WorkoutType {
  return {
    id: text(row.id),
    name: text(row.name),
    icon: text(row.icon) || 'activity',
    met: numOrNull(row.met),
    kcalPerMin: numOrNull(row.kcal_per_min),
    isBuiltin: Boolean(row.is_builtin),
  }
}

function mapWorkout(row: Row): Workout {
  const intensity = text(row.intensity)
  return {
    id: text(row.id),
    logDate: text(row.log_date),
    workoutTypeId: text(row.workout_type_id),
    durationMin: num(row.duration_min),
    intensity: intensity === 'low' || intensity === 'high' ? intensity : 'moderate',
    kcalBurned: num(row.kcal_burned),
    note: text(row.note) || null,
  }
}

function mapMeasurementType(row: Row): MeasurementType {
  return {
    id: text(row.id),
    name: text(row.name),
    unit: text(row.unit),
    targetValue: numOrNull(row.target_value),
    sortOrder: num(row.sort_order),
    isHidden: Boolean(row.is_hidden),
    isBuiltin: Boolean(row.is_builtin),
  }
}

function mapMeasurement(row: Row): MeasurementLog {
  return {
    id: text(row.id),
    logDate: text(row.log_date),
    measurementTypeId: text(row.measurement_type_id),
    value: num(row.value),
  }
}

function mapPreset(row: Row): WaterPreset {
  return {
    id: text(row.id),
    label: text(row.label),
    amountMl: num(row.amount_ml),
    sortOrder: num(row.sort_order),
  }
}

function mapMetric(row: Row): DailyMetric {
  const phase = text(row.cycle_phase)
  return {
    logDate: text(row.log_date),
    weightKg: numOrNull(row.weight_kg),
    waterMl: num(row.water_ml),
    sleepHours: numOrNull(row.sleep_hours),
    energy: numOrNull(row.energy),
    mood: numOrNull(row.mood),
    cyclePhase:
      phase === 'menstruation' || phase === 'follicular' || phase === 'ovulation' || phase === 'luteal'
        ? phase
        : null,
    note: text(row.note) || null,
    customValues: customValues(row.custom_values),
  }
}

function metricToRow(metric: DailyMetric): Row {
  return {
    log_date: metric.logDate,
    weight_kg: metric.weightKg,
    water_ml: metric.waterMl,
    sleep_hours: metric.sleepHours,
    energy: metric.energy,
    mood: metric.mood,
    cycle_phase: metric.cyclePhase,
    note: metric.note,
    custom_values: metric.customValues,
  }
}

function mapTag(row: Row): CustomTag {
  const kind = text(row.kind)
  return {
    id: text(row.id),
    name: text(row.name),
    kind: kind === 'number' || kind === 'text' ? kind : 'flag',
    unit: text(row.unit) || null,
    sortOrder: num(row.sort_order),
    isVisible: Boolean(row.is_visible),
  }
}

function mapReminder(row: Row): Reminder {
  return {
    id: text(row.id),
    time: text(row.time_of_day),
    days: daysOf(row.days),
    text: text(row.body),
    enabled: Boolean(row.enabled),
  }
}

const BASE_MEASUREMENTS: Array<[string, string, number]> = [
  ['Талія', 'см', 1],
  ['Стегна', 'см', 2],
  ['Груди', 'см', 3],
  ['Шия', 'см', 4],
  ['Рука', 'см', 5],
  ['Стегно', 'см', 6],
]

async function ensureMeasurements(userId: string, types: MeasurementType[]): Promise<MeasurementType[]> {
  const missing = BASE_MEASUREMENTS.filter(([name]) => !types.some((type) => type.name === name))
  if (missing.length === 0) return types
  const rows = missing.map(([name, unit, sortOrder]) => ({
    user_id: userId,
    name,
    unit,
    sort_order: sortOrder,
    is_hidden: false,
    is_builtin: true,
  }))
  const { error } = await getSupabase().from('measurement_types').insert(rows)
  if (error) return types
  const refreshed = await getSupabase()
    .from('measurement_types')
    .select('*')
    .eq('user_id', userId)
    .order('sort_order')
  if (refreshed.error || !refreshed.data) return types
  return (refreshed.data as Row[]).map(mapMeasurementType)
}

export type TrackerBundle = {
  extrasLocal: boolean
  meals: MealType[]
  foods: FoodItem[]
  logs: FoodLog[]
  favorites: Favorite[]
  ingredients: RecipeIngredient[]
  plans: MealPlanItem[]
  workoutTypes: WorkoutType[]
  workouts: Workout[]
  measurementTypes: MeasurementType[]
  measurementLogs: MeasurementLog[]
  presets: WaterPreset[]
  metrics: DailyMetric[]
  tags: CustomTag[]
  reminders: Reminder[]
}

const FOOD_COLUMNS =
  'id, name, brand, kcal_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g, is_recipe, is_template, default_unit, serving_grams, measures'

export async function loadTracker(userId: string, date: string): Promise<TrackerBundle> {
  const supabase = getSupabase()
  const today = todayInKyiv()
  const logStart = minIso(addIsoDays(today, -35), date)
  const logEnd = maxIso(today, date)
  const withBarcode = await barcodeColumnExists()
  const remote = await extrasAreRemote()
  const foodColumns = withBarcode ? FOOD_COLUMNS.replace('brand,', 'brand, barcode,') : FOOD_COLUMNS

  const [
    meals,
    foods,
    logs,
    workoutTypes,
    workouts,
    measurementTypes,
    measurementLogs,
    presets,
    metrics,
    tags,
  ] = await Promise.all([
    supabase.from('meal_types').select('*').eq('user_id', userId).order('sort_order'),
    supabase.from('food_items').select(foodColumns).eq('user_id', userId).order('name'),
    supabase
      .from('food_logs')
      .select('*')
      .eq('user_id', userId)
      .gte('log_date', logStart)
      .lte('log_date', logEnd),
    supabase.from('workout_types').select('*').eq('user_id', userId).order('name'),
    supabase
      .from('workouts')
      .select('*')
      .eq('user_id', userId)
      .gte('log_date', logStart)
      .lte('log_date', logEnd),
    supabase.from('measurement_types').select('*').eq('user_id', userId).order('sort_order'),
    supabase.from('measurement_logs').select('*').eq('user_id', userId).order('log_date'),
    supabase.from('water_presets').select('*').eq('user_id', userId).order('sort_order'),
    supabase.from('daily_metrics').select('*').eq('user_id', userId).order('log_date'),
    supabase.from('custom_tags').select('*').eq('user_id', userId).order('sort_order'),
  ])

  for (const result of [meals, foods, logs, workoutTypes, workouts, measurementTypes, measurementLogs, presets, metrics, tags]) {
    if (result.error) throw new Error(result.error.message)
  }

  const bag = readBag(userId)
  let favorites = bag.favorites
  let ingredients = bag.ingredients
  let plans = bag.plans
  let reminders = bag.reminders

  if (remote) {
    const [favoriteRows, ingredientRows, planRows, reminderRows] = await Promise.all([
      supabase.from('favorites').select('*').eq('user_id', userId),
      supabase.from('recipe_ingredients').select('*').eq('user_id', userId),
      supabase.from('meal_plans').select('*').eq('user_id', userId),
      supabase.from('reminders').select('*').eq('user_id', userId),
    ])
    if (favoriteRows.error || ingredientRows.error || planRows.error || reminderRows.error) {
      throw new Error(
        favoriteRows.error?.message ||
          ingredientRows.error?.message ||
          planRows.error?.message ||
          reminderRows.error?.message ||
          'Не вдалося прочитати щоденник.',
      )
    }
    favorites = (favoriteRows.data as Row[]).map(mapFavorite)
    ingredients = (ingredientRows.data as Row[]).map(mapIngredient)
    plans = (planRows.data as Row[]).map(mapPlan)
    reminders = (reminderRows.data as Row[]).map(mapReminder)

    if (favorites.length === 0 && bag.favorites.length > 0) {
      await supabase.from('favorites').insert(bag.favorites.map((item) => favoriteRow(userId, item)))
      favorites = bag.favorites
      bag.favorites = []
    }
    if (ingredients.length === 0 && bag.ingredients.length > 0) {
      await supabase.from('recipe_ingredients').insert(bag.ingredients.map((item) => ingredientRow(userId, item)))
      ingredients = bag.ingredients
      bag.ingredients = []
    }
    if (plans.length === 0 && bag.plans.length > 0) {
      await supabase.from('meal_plans').insert(bag.plans.map((item) => planRow(userId, item)))
      plans = bag.plans
      bag.plans = []
    }
    if (reminders.length === 0 && bag.reminders.length > 0) {
      await supabase.from('reminders').insert(bag.reminders.map((item) => reminderRow(userId, item)))
      reminders = bag.reminders
      bag.reminders = []
    }
    writeBag(userId, bag)
  }

  const foodRows = (foods.data as unknown as Row[]).map((row) =>
    mapFood(row, withBarcode ? text(row.barcode) || bag.barcodes[text(row.id)] || null : bag.barcodes[text(row.id)] || null),
  )
  const measurementList = await ensureMeasurements(userId, (measurementTypes.data as Row[]).map(mapMeasurementType))

  return {
    extrasLocal: !remote,
    meals: (meals.data as Row[]).map(mapMeal),
    foods: foodRows,
    logs: (logs.data as Row[]).map(mapLog),
    favorites,
    ingredients,
    plans,
    workoutTypes: (workoutTypes.data as Row[]).map(mapWorkoutType),
    workouts: (workouts.data as Row[]).map(mapWorkout),
    measurementTypes: measurementList,
    measurementLogs: (measurementLogs.data as Row[]).map(mapMeasurement),
    presets: (presets.data as Row[]).map(mapPreset),
    metrics: (metrics.data as Row[]).map(mapMetric),
    tags: (tags.data as Row[]).map(mapTag),
    reminders,
  }
}

export type FoodInput = {
  name: string
  brand: string | null
  barcode: string | null
  kcalPer100g: number
  proteinPer100g: number
  fatPer100g: number
  carbsPer100g: number
  isRecipe?: boolean
  defaultUnit: FoodUnit
  servingGrams: number | null
  measures: FoodMeasure[]
}

function foodRow(userId: string, input: FoodInput, withBarcode: boolean): Row {
  const row: Row = {
    user_id: userId,
    name: input.name,
    brand: input.brand,
    kcal_per_100g: input.kcalPer100g,
    protein_per_100g: input.proteinPer100g,
    fat_per_100g: input.fatPer100g,
    carbs_per_100g: input.carbsPer100g,
    is_recipe: Boolean(input.isRecipe),
    is_template: false,
    default_unit: input.defaultUnit,
    serving_grams: input.servingGrams,
    measures: input.measures,
  }
  if (withBarcode) row.barcode = input.barcode
  return row
}

export type CatalogFoodInput = {
  id: string
  name: string
  calories: number
  protein: number
  fat: number
  carbs: number
  servingSize: number
  isCustom: boolean
}

export async function searchFoodCatalog(query: string): Promise<CatalogFoodInput[]> {
  const search = query.trim().replace(/[%_]/g, '')
  if (!search) return []
  const { data, error } = await getSupabase()
    .from('food_catalog')
    .select('id,name,calories,protein,fat,carbs,serving_size,is_custom')
    .ilike('name', `%${search}%`)
    .order('name')
    .limit(30)
  if (error) throw new Error(error.message)
  return ((data ?? []) as Row[]).map((row) => ({
    id: text(row.id),
    name: text(row.name),
    calories: num(row.calories),
    protein: num(row.protein),
    fat: num(row.fat),
    carbs: num(row.carbs),
    servingSize: num(row.serving_size, 100),
    isCustom: Boolean(row.is_custom),
  }))
}

export async function saveCustomCatalogFood(userId: string, input: FoodInput, foodItemId: string): Promise<void> {
  const servingSize = input.servingGrams ?? 100
  const row = {
    name: input.name.trim(),
    calories: input.kcalPer100g * servingSize / 100,
    protein: input.proteinPer100g * servingSize / 100,
    fat: input.fatPer100g * servingSize / 100,
    carbs: input.carbsPer100g * servingSize / 100,
    serving_size: servingSize,
    is_custom: true,
    user_id: userId,
    food_item_id: foodItemId,
  }
  const existing = await getSupabase().from('food_catalog')
    .select('id').eq('user_id', userId).eq('food_item_id', foodItemId).maybeSingle()
  if (existing.error) throw new Error(existing.error.message)
  const result = existing.data
    ? await getSupabase().from('food_catalog').update(row).eq('id', existing.data.id).eq('user_id', userId)
    : await getSupabase().from('food_catalog').insert(row)
  if (result.error) throw new Error(result.error.message)
}

export async function createFood(userId: string, input: FoodInput): Promise<string> {
  const withBarcode = await barcodeColumnExists()
  const { data, error } = await getSupabase()
    .from('food_items')
    .insert(foodRow(userId, input, withBarcode))
    .select('id')
    .single()
  const created = must(error, data) as Row
  const id = text(created.id)
  if (!withBarcode) rememberBarcode(userId, id, input.barcode)
  return id
}

export async function updateFood(userId: string, id: string, input: FoodInput): Promise<void> {
  const withBarcode = await barcodeColumnExists()
  const { error } = await getSupabase().from('food_items').update(foodRow(userId, input, withBarcode)).eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
  if (!withBarcode) rememberBarcode(userId, id, input.barcode)
}

export async function deleteFood(userId: string, id: string): Promise<void> {
  const { error } = await getSupabase().from('food_items').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
  const bag = readBag(userId)
  bag.ingredients = bag.ingredients.filter((item) => item.recipeId !== id && item.foodItemId !== id)
  bag.favorites = bag.favorites.filter((item) => item.foodItemId !== id)
  delete bag.barcodes[id]
  writeBag(userId, bag)
  if (await extrasAreRemote()) {
    await getSupabase().from('recipe_ingredients').delete().eq('user_id', userId).eq('recipe_id', id)
  }
}

export async function renameBrand(userId: string, from: string, to: string | null): Promise<void> {
  const { error } = await getSupabase().from('food_items').update({ brand: to }).eq('user_id', userId).eq('brand', from)
  if (error) throw new Error(error.message)
}

export async function createMeal(userId: string, name: string, sortOrder: number): Promise<void> {
  const { error } = await getSupabase().from('meal_types').insert({
    user_id: userId,
    name,
    sort_order: sortOrder,
    is_visible: true,
    is_builtin: false,
  })
  if (error) throw new Error(error.message)
}

export async function updateMeal(userId: string, id: string, patch: Partial<Pick<MealType, 'name' | 'isVisible' | 'sortOrder'>>): Promise<void> {
  const row: Row = {}
  if (patch.name !== undefined) row.name = patch.name
  if (patch.isVisible !== undefined) row.is_visible = patch.isVisible
  if (patch.sortOrder !== undefined) row.sort_order = patch.sortOrder
  const { error } = await getSupabase().from('meal_types').update(row).eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function reorder(table: 'meal_types' | 'measurement_types' | 'water_presets', ids: string[]): Promise<void> {
  const supabase = getSupabase()
  const results = await Promise.all(
    ids.map((id, index) => supabase.from(table).update({ sort_order: index + 1 }).eq('id', id)),
  )
  const failed = results.find((result) => result.error)
  if (failed?.error) throw new Error(failed.error.message)
}

export async function deleteMeal(userId: string, id: string): Promise<void> {
  const supabase = getSupabase()
  const fallback = await supabase.from('meal_types')
    .select('id').eq('user_id', userId).eq('is_visible', true).neq('id', id).order('sort_order').limit(1).maybeSingle()
  if (fallback.error) throw new Error(fallback.error.message)
  if (!fallback.data) throw new Error('Спочатку створіть іншу секцію: записи їжі потрібно зберегти.')
  const moved = await supabase.from('food_logs').update({ meal_type_id: fallback.data.id })
    .eq('user_id', userId).eq('meal_type_id', id)
  if (moved.error) throw new Error(moved.error.message)
  const { error } = await supabase.from('meal_types').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function insertFoodLog(userId: string, input: FoodLogInput): Promise<void> {
  await insertFoodLogs(userId, [input])
}

export async function insertFoodLogs(userId: string, inputs: FoodLogInput[]): Promise<void> {
  if (inputs.length === 0) return
  const entries = inputs.map((input) => {
    const id = newId()
    return {
      id,
      row: {
        id,
        user_id: userId,
        log_date: input.logDate,
        meal_type_id: input.mealTypeId,
        food_item_id: input.foodItemId,
        name: input.name,
        grams: input.grams,
        portion: input.portion,
        unit: input.unit,
        kcal: input.kcal,
        protein_g: input.proteinG,
        fat_g: input.fatG,
        carbs_g: input.carbsG,
      },
      optimistic: { ...input, id } satisfies FoodLog,
    }
  })
  if (!navigator.onLine) {
    for (const entry of entries) {
      queueOfflineWrite(userId, {
        table: 'food_logs',
        row: entry.row,
        conflict: 'id',
        optimistic: { kind: 'food', value: entry.optimistic },
      })
    }
    return
  }
  const { error } = await getSupabase().from('food_logs').insert(entries.map((entry) => entry.row))
  if (error) {
    if (isNetworkError(error.message)) {
      for (const entry of entries) {
        queueOfflineWrite(userId, {
          table: 'food_logs',
          row: entry.row,
          conflict: 'id',
          optimistic: { kind: 'food', value: entry.optimistic },
        })
      }
      return
    }
    throw new Error(error.message)
  }
}

export async function updateFoodLog(userId: string, id: string, input: Pick<FoodLog, 'grams' | 'portion' | 'kcal' | 'proteinG' | 'fatG' | 'carbsG'>): Promise<void> {
  const { error } = await getSupabase()
    .from('food_logs')
    .update({
      grams: input.grams,
      portion: input.portion,
      kcal: input.kcal,
      protein_g: input.proteinG,
      fat_g: input.fatG,
      carbs_g: input.carbsG,
    })
    .eq('id', id)
    .eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function deleteFoodLog(userId: string, id: string): Promise<void> {
  const { error } = await getSupabase().from('food_logs').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function copyFoodLogs(userId: string, sourceDate: string, targetDate: string, mealTypeId?: string): Promise<number> {
  let query = getSupabase().from('food_logs').select('*').eq('user_id', userId).eq('log_date', sourceDate)
  if (mealTypeId) query = query.eq('meal_type_id', mealTypeId)
  const { data, error } = await query
  if (error) throw new Error(error.message)
  const rows = (data as Row[] | null) ?? []
  if (rows.length === 0) throw new Error('За обрану дату записів немає.')
  const payload = rows.map((row) => ({
    user_id: userId,
    log_date: targetDate,
    meal_type_id: row.meal_type_id,
    food_item_id: row.food_item_id,
    name: row.name,
    grams: row.grams,
    portion: row.portion,
    unit: row.unit,
    kcal: row.kcal,
    protein_g: row.protein_g,
    fat_g: row.fat_g,
    carbs_g: row.carbs_g,
  }))
  const inserted = await getSupabase().from('food_logs').insert(payload)
  if (inserted.error) throw new Error(inserted.error.message)
  return rows.length
}

function favoriteRow(userId: string, item: Favorite): Row {
  return {
    id: item.id,
    user_id: userId,
    food_item_id: item.foodItemId,
    meal_type_id: item.mealTypeId,
    name: item.name,
    portion: item.portion,
    unit: item.unit,
    grams: item.grams,
  }
}

export async function addFavorite(userId: string, item: Omit<Favorite, 'id'>): Promise<void> {
  const favorite: Favorite = { ...item, id: newId() }
  if (await extrasAreRemote()) {
    const { error } = await getSupabase().from('favorites').insert(favoriteRow(userId, favorite))
    if (error) throw new Error(error.message)
    return
  }
  const bag = readBag(userId)
  bag.favorites = [favorite, ...bag.favorites]
  writeBag(userId, bag)
}

export async function deleteFavorite(userId: string, id: string): Promise<void> {
  if (await extrasAreRemote()) {
    const { error } = await getSupabase().from('favorites').delete().eq('id', id).eq('user_id', userId)
    if (error) throw new Error(error.message)
    return
  }
  const bag = readBag(userId)
  bag.favorites = bag.favorites.filter((item) => item.id !== id)
  writeBag(userId, bag)
}

function ingredientRow(userId: string, item: RecipeIngredient): Row {
  return {
    id: item.id,
    user_id: userId,
    recipe_id: item.recipeId,
    food_item_id: item.foodItemId,
    name: item.name,
    grams: item.grams,
  }
}

export async function replaceRecipeIngredients(userId: string, recipeId: string, items: Array<Omit<RecipeIngredient, 'id' | 'recipeId'>>): Promise<void> {
  const next = items.map((item) => ({ ...item, id: newId(), recipeId }))
  if (await extrasAreRemote()) {
    const removed = await getSupabase().from('recipe_ingredients').delete().eq('user_id', userId).eq('recipe_id', recipeId)
    if (removed.error) throw new Error(removed.error.message)
    if (next.length === 0) return
    const { error } = await getSupabase().from('recipe_ingredients').insert(next.map((item) => ingredientRow(userId, item)))
    if (error) throw new Error(error.message)
    return
  }
  const bag = readBag(userId)
  bag.ingredients = [...bag.ingredients.filter((item) => item.recipeId !== recipeId), ...next]
  writeBag(userId, bag)
}

function planRow(userId: string, item: MealPlanItem): Row {
  return {
    id: item.id,
    user_id: userId,
    plan_date: item.planDate,
    meal_type_id: item.mealTypeId,
    food_item_id: item.foodItemId,
    name: item.name,
    grams: item.grams,
    portion: item.portion,
    unit: item.unit,
    kcal: item.kcal,
    protein_g: item.proteinG,
    fat_g: item.fatG,
    carbs_g: item.carbsG,
  }
}

export async function addPlan(userId: string, item: Omit<MealPlanItem, 'id'>): Promise<void> {
  const plan: MealPlanItem = { ...item, id: newId() }
  if (await extrasAreRemote()) {
    const { error } = await getSupabase().from('meal_plans').insert(planRow(userId, plan))
    if (error) throw new Error(error.message)
    return
  }
  const bag = readBag(userId)
  bag.plans = [...bag.plans, plan]
  writeBag(userId, bag)
}

export async function deletePlan(userId: string, id: string): Promise<void> {
  if (await extrasAreRemote()) {
    const { error } = await getSupabase().from('meal_plans').delete().eq('id', id).eq('user_id', userId)
    if (error) throw new Error(error.message)
    return
  }
  const bag = readBag(userId)
  bag.plans = bag.plans.filter((item) => item.id !== id)
  writeBag(userId, bag)
}

export async function applyPlan(userId: string, date: string, plans: MealPlanItem[]): Promise<number> {
  const day = plans.filter((item) => item.planDate === date)
  if (day.length === 0) throw new Error('На цей день у плані нічого немає.')
  await Promise.all(day.map((item) => insertFoodLog(userId, {
    logDate: date,
    mealTypeId: item.mealTypeId,
    foodItemId: item.foodItemId,
    name: item.name,
    grams: item.grams,
    portion: item.portion,
    unit: item.unit,
    kcal: item.kcal,
    proteinG: item.proteinG,
    fatG: item.fatG,
    carbsG: item.carbsG,
  })))
  return day.length
}

function reminderRow(userId: string, item: Reminder): Row {
  return {
    id: item.id,
    user_id: userId,
    time_of_day: item.time,
    days: item.days,
    body: item.text,
    enabled: item.enabled,
  }
}

export async function saveReminder(userId: string, item: Reminder): Promise<void> {
  if (await extrasAreRemote()) {
    const { error } = await getSupabase().from('reminders').upsert(reminderRow(userId, item))
    if (error) throw new Error(error.message)
    return
  }
  const bag = readBag(userId)
  const index = bag.reminders.findIndex((reminder) => reminder.id === item.id)
  if (index >= 0) bag.reminders[index] = item
  else bag.reminders = [...bag.reminders, item]
  writeBag(userId, bag)
}

export async function deleteReminder(userId: string, id: string): Promise<void> {
  if (await extrasAreRemote()) {
    const { error } = await getSupabase().from('reminders').delete().eq('id', id).eq('user_id', userId)
    if (error) throw new Error(error.message)
    return
  }
  const bag = readBag(userId)
  bag.reminders = bag.reminders.filter((item) => item.id !== id)
  writeBag(userId, bag)
}

export async function saveWorkoutType(
  userId: string,
  input: { id?: string; name: string; icon: string; met: number | null; kcalPerMin: number | null },
): Promise<void> {
  const row = {
    user_id: userId,
    name: input.name,
    icon: input.icon,
    met: input.met,
    kcal_per_min: input.kcalPerMin,
    is_builtin: false,
  }
  if (input.id) {
    const { error } = await getSupabase()
      .from('workout_types')
      .update({ name: input.name, icon: input.icon, met: input.met, kcal_per_min: input.kcalPerMin })
      .eq('id', input.id)
      .eq('user_id', userId)
    if (error) throw new Error(error.message)
    return
  }
  const { error } = await getSupabase().from('workout_types').insert(row)
  if (error) throw new Error(error.message)
}

export async function deleteWorkoutType(userId: string, id: string): Promise<void> {
  const { error } = await getSupabase().from('workout_types').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function addWorkout(
  userId: string,
  input: {
    logDate: string
    workoutTypeId: string
    durationMin: number
    intensity: Intensity
    kcalBurned: number
    note: string | null
  },
): Promise<void> {
  const id = newId()
  const row = {
    id,
    user_id: userId,
    log_date: input.logDate,
    workout_type_id: input.workoutTypeId,
    duration_min: input.durationMin,
    intensity: input.intensity,
    kcal_burned: input.kcalBurned,
    note: input.note,
  }
  const optimistic: Workout = {
    id,
    logDate: input.logDate,
    workoutTypeId: input.workoutTypeId,
    durationMin: input.durationMin,
    intensity: input.intensity,
    kcalBurned: input.kcalBurned,
    note: input.note,
  }
  if (!navigator.onLine) {
    queueOfflineWrite(userId, { table: 'workouts', row, conflict: 'id', optimistic: { kind: 'workout', value: optimistic } })
    return
  }
  const { error } = await getSupabase().from('workouts').insert(row)
  if (error) {
    if (isNetworkError(error.message)) {
      queueOfflineWrite(userId, { table: 'workouts', row, conflict: 'id', optimistic: { kind: 'workout', value: optimistic } })
      return
    }
    throw new Error(error.message)
  }
}

export async function deleteWorkout(userId: string, id: string): Promise<void> {
  const { error } = await getSupabase().from('workouts').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function saveWaterPreset(userId: string, input: { id?: string; label: string; amountMl: number; sortOrder: number }): Promise<void> {
  if (input.id) {
    const { error } = await getSupabase()
      .from('water_presets')
      .update({ label: input.label, amount_ml: input.amountMl })
      .eq('id', input.id)
      .eq('user_id', userId)
    if (error) throw new Error(error.message)
    return
  }
  const { error } = await getSupabase().from('water_presets').insert({
    user_id: userId,
    label: input.label,
    amount_ml: input.amountMl,
    sort_order: input.sortOrder,
  })
  if (error) throw new Error(error.message)
}

export async function deleteWaterPreset(userId: string, id: string): Promise<void> {
  const { error } = await getSupabase().from('water_presets').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function saveDaily(userId: string, date: string, patch: Partial<Omit<DailyMetric, 'logDate'>>): Promise<void> {
  const supabase = getSupabase()
  let current: Row = {}
  if (navigator.onLine) {
    const existing = await supabase.from('daily_metrics').select('*').eq('user_id', userId).eq('log_date', date).maybeSingle()
    if (existing.error) {
      if (!isNetworkError(existing.error.message)) throw new Error(existing.error.message)
      const cached = cachedMetric(userId, date)
      current = cached ? metricToRow(cached) : {}
    } else current = (existing.data ?? {}) as Row
  } else {
    const cached = cachedMetric(userId, date)
    current = cached ? metricToRow(cached) : {}
  }
  const row = {
    user_id: userId,
    log_date: date,
    weight_kg: patch.weightKg !== undefined ? patch.weightKg : current.weight_kg ?? null,
    water_ml: patch.waterMl !== undefined ? patch.waterMl : num(current.water_ml),
    sleep_hours: patch.sleepHours !== undefined ? patch.sleepHours : current.sleep_hours ?? null,
    energy: patch.energy !== undefined ? patch.energy : current.energy ?? null,
    mood: patch.mood !== undefined ? patch.mood : current.mood ?? null,
    cycle_phase: patch.cyclePhase !== undefined ? patch.cyclePhase : current.cycle_phase ?? null,
    note: patch.note !== undefined ? patch.note : current.note ?? null,
    custom_values: patch.customValues !== undefined ? patch.customValues : current.custom_values ?? {},
  }
  const optimistic: DailyMetric = {
    logDate: date,
    weightKg: numOrNull(row.weight_kg),
    waterMl: num(row.water_ml),
    sleepHours: numOrNull(row.sleep_hours),
    energy: numOrNull(row.energy),
    mood: numOrNull(row.mood),
    cyclePhase: row.cycle_phase === 'menstruation' || row.cycle_phase === 'follicular' || row.cycle_phase === 'ovulation' || row.cycle_phase === 'luteal' ? row.cycle_phase : null,
    note: typeof row.note === 'string' ? row.note : null,
    customValues: customValues(row.custom_values),
  }
  if (!navigator.onLine) {
    queueOfflineWrite(userId, { table: 'daily_metrics', row, conflict: 'user_id,log_date', optimistic: { kind: 'daily', value: optimistic } })
    return
  }
  const saved = await supabase.from('daily_metrics').upsert(row, { onConflict: 'user_id,log_date' })
  if (saved.error) {
    if (isNetworkError(saved.error.message)) {
      queueOfflineWrite(userId, { table: 'daily_metrics', row, conflict: 'user_id,log_date', optimistic: { kind: 'daily', value: optimistic } })
      return
    }
    throw new Error(saved.error.message)
  }
}

export async function addWater(userId: string, date: string, amountMl: number): Promise<void> {
  let currentWater = cachedMetric(userId, date)?.waterMl ?? 0
  if (navigator.onLine) {
    const { data, error } = await getSupabase()
      .from('daily_metrics').select('water_ml').eq('user_id', userId).eq('log_date', date).maybeSingle()
    if (error && !isNetworkError(error.message)) throw new Error(error.message)
    if (!error) currentWater = num((data as Row | null)?.water_ml)
  }
  const next = Math.max(0, currentWater + amountMl)
  await saveDaily(userId, date, { waterMl: next })
}

export async function saveMeasurementType(
  userId: string,
  input: { id?: string; name: string; unit: string; targetValue: number | null; sortOrder: number },
): Promise<void> {
  if (input.id) {
    const { error } = await getSupabase()
      .from('measurement_types')
      .update({ name: input.name, unit: input.unit, target_value: input.targetValue })
      .eq('id', input.id)
      .eq('user_id', userId)
    if (error) throw new Error(error.message)
    return
  }
  const { error } = await getSupabase().from('measurement_types').insert({
    user_id: userId,
    name: input.name,
    unit: input.unit,
    target_value: input.targetValue,
    sort_order: input.sortOrder,
    is_hidden: false,
    is_builtin: false,
  })
  if (error) throw new Error(error.message)
}

export async function createMeasurementType(
  userId: string,
  input: { name: string; unit: string; targetValue: number | null; sortOrder: number },
): Promise<string> {
  const { data, error } = await getSupabase().from('measurement_types').insert({
    user_id: userId,
    name: input.name,
    unit: input.unit,
    target_value: input.targetValue,
    sort_order: input.sortOrder,
    is_hidden: false,
    is_builtin: false,
  }).select('id').single()
  if (error) throw new Error(error.message)
  return text((data as Row).id)
}

export async function updateMeasurementVisibility(userId: string, id: string, isHidden: boolean): Promise<void> {
  const { error } = await getSupabase().from('measurement_types').update({ is_hidden: isHidden }).eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function deleteMeasurementType(userId: string, id: string): Promise<void> {
  const logs = await getSupabase().from('measurement_logs').delete().eq('user_id', userId).eq('measurement_type_id', id)
  if (logs.error) throw new Error(logs.error.message)
  const removed = await getSupabase().from('measurement_types').delete().eq('id', id).eq('user_id', userId)
  if (removed.error) throw new Error(removed.error.message)
}

export async function addMeasurement(userId: string, input: { logDate: string; measurementTypeId: string; value: number }): Promise<void> {
  const id = newId()
  const row = {
    id,
    user_id: userId,
    log_date: input.logDate,
    measurement_type_id: input.measurementTypeId,
    value: input.value,
  }
  const optimistic: MeasurementLog = { id, ...input }
  if (!navigator.onLine) {
    queueOfflineWrite(userId, { table: 'measurement_logs', row, conflict: 'id', optimistic: { kind: 'measurement', value: optimistic } })
    return
  }
  const { error } = await getSupabase().from('measurement_logs').insert(row)
  if (error) {
    if (isNetworkError(error.message)) {
      queueOfflineWrite(userId, { table: 'measurement_logs', row, conflict: 'id', optimistic: { kind: 'measurement', value: optimistic } })
      return
    }
    throw new Error(error.message)
  }
}

export async function deleteMeasurement(userId: string, id: string): Promise<void> {
  const { error } = await getSupabase().from('measurement_logs').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function saveTag(
  userId: string,
  input: { id?: string; name: string; kind: TagKind; unit: string | null; sortOrder: number },
): Promise<void> {
  if (input.id) {
    const { error } = await getSupabase()
      .from('custom_tags')
      .update({ name: input.name, kind: input.kind, unit: input.unit })
      .eq('id', input.id)
      .eq('user_id', userId)
    if (error) throw new Error(error.message)
    return
  }
  const { error } = await getSupabase().from('custom_tags').insert({
    user_id: userId,
    name: input.name,
    kind: input.kind,
    unit: input.unit,
    sort_order: input.sortOrder,
    is_visible: true,
  })
  if (error) throw new Error(error.message)
}

export async function updateTagVisibility(userId: string, id: string, isVisible: boolean): Promise<void> {
  const { error } = await getSupabase().from('custom_tags').update({ is_visible: isVisible }).eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function deleteTag(userId: string, id: string): Promise<void> {
  const { error } = await getSupabase().from('custom_tags').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export function friendlyDbError(message: string): string {
  if (/foreign key|23503/i.test(message)) {
    return 'Спочатку приберіть пов’язані записи або приховайте цей елемент.'
  }
  return message
}
