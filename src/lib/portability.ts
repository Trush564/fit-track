import { readBag, writeBag } from './extras.ts'
import { readWaterGoal, writeWaterGoal } from './waterGoal.ts'
import { getSupabase } from './supabase.ts'

type Row = Record<string, unknown>

const USER_TABLES = [
  'meal_types',
  'food_items',
  'recipe_ingredients',
  'favorites',
  'meal_plans',
  'food_logs',
  'workout_types',
  'workouts',
  'measurement_types',
  'measurement_logs',
  'water_presets',
  'daily_metrics',
  'custom_tags',
  'reminders',
] as const

const LOCAL_TABLES = new Set(['recipe_ingredients', 'favorites', 'meal_plans', 'reminders'])

const PROFILE_KEYS = [
  'name',
  'sex',
  'age',
  'height_cm',
  'current_weight_kg',
  'target_weight_kg',
  'activity_level',
  'scenario',
  'manual_kcal',
  'manual_protein_g',
  'manual_fat_g',
  'manual_carbs_g',
  'bmr',
  'tdee',
  'count_burned_kcal',
  'macro_input',
  'theme',
  'compact_mode',
  'home_card_order',
  'home_hidden_cards',
  'pause_mode',
  'anti_slip_kcal',
  'anti_slip_from',
  'anti_slip_until',
]

export type ExportBundle = {
  version: 1
  exportedAt: string
  settings: { waterGoalMl: number }
  profile: Row | null
  tables: Record<string, Row[]>
}

function bagRows(userId: string): Record<string, Row[]> {
  const bag = readBag(userId)
  return {
    favorites: bag.favorites.map((item) => ({
      id: item.id,
      user_id: userId,
      food_item_id: item.foodItemId,
      meal_type_id: item.mealTypeId,
      name: item.name,
      portion: item.portion,
      unit: item.unit,
      grams: item.grams,
    })),
    recipe_ingredients: bag.ingredients.map((item) => ({
      id: item.id,
      user_id: userId,
      recipe_id: item.recipeId,
      food_item_id: item.foodItemId,
      name: item.name,
      grams: item.grams,
    })),
    meal_plans: bag.plans.map((item) => ({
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
    })),
    reminders: bag.reminders.map((item) => ({
      id: item.id,
      user_id: userId,
      time_of_day: item.time,
      days: item.days,
      body: item.text,
      enabled: item.enabled,
    })),
  }
}

async function readTable(userId: string, table: string): Promise<Row[]> {
  const column = table === 'profiles' ? 'id' : 'user_id'
  const { data, error } = await getSupabase().from(table).select('*').eq(column, userId)
  if (error) throw new Error(error.message)
  return (data ?? []) as Row[]
}

export async function buildExport(userId: string): Promise<ExportBundle> {
  const profileRows = await readTable(userId, 'profiles')
  const local = bagRows(userId)
  const tables: Record<string, Row[]> = {}
  for (const table of USER_TABLES) {
    try {
      tables[table] = await readTable(userId, table)
      if (LOCAL_TABLES.has(table) && tables[table].length === 0 && local[table]?.length) {
        tables[table] = local[table]
      }
    } catch (error) {
      if (!LOCAL_TABLES.has(table)) throw error
      tables[table] = local[table] ?? []
    }
  }
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: { waterGoalMl: readWaterGoal() },
    profile: profileRows[0] ?? null,
    tables,
  }
}

export function bundleToCsv(bundle: ExportBundle): string {
  const lines = ['table,json']
  if (bundle.profile) lines.push(`profile,${csvEscape(JSON.stringify(bundle.profile))}`)
  lines.push(`settings,${csvEscape(JSON.stringify(bundle.settings))}`)
  for (const [table, rows] of Object.entries(bundle.tables)) {
    for (const row of rows) lines.push(`${table},${csvEscape(JSON.stringify(row))}`)
  }
  return lines.join('\n')
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replaceAll('"', '""')}"`
  return value
}

function parseCsv(text: string): Array<{ table: string; json: string }> {
  const rows: string[][] = []
  let cell = ''
  let row: string[] = []
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"'
          index += 1
        } else quoted = false
      } else cell += char
      continue
    }
    if (char === '"') quoted = true
    else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (char !== '\r') cell += char
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.slice(1).filter((item) => item[0]).map((item) => ({ table: item[0], json: item[1] ?? '' }))
}

export function parseImport(text: string): ExportBundle {
  const trimmed = text.trim()
  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as ExportBundle
    if (parsed.version !== 1 || !parsed.tables) throw new Error('Файл не схожий на експорт Fit Track.')
    return parsed
  }
  const entries = parseCsv(trimmed)
  const tables: Record<string, Row[]> = {}
  let settings = { waterGoalMl: readWaterGoal() }
  let profile: Row | null = null
  for (const entry of entries) {
    const value = JSON.parse(entry.json) as Row
    if (entry.table === 'settings') settings = value as { waterGoalMl: number }
    else if (entry.table === 'profile') profile = value
    else {
      tables[entry.table] ??= []
      tables[entry.table].push(value)
    }
  }
  return { version: 1, exportedAt: '', settings, profile, tables }
}

function owned(userId: string, row: Row): Row {
  const next: Row = { ...row, user_id: userId }
  delete next.created_at
  return next
}

export async function importBundle(userId: string, bundle: ExportBundle): Promise<void> {
  const supabase = getSupabase()
  if (bundle.settings?.waterGoalMl) writeWaterGoal(bundle.settings.waterGoalMl)

  if (bundle.profile) {
    const patch: Row = {}
    for (const key of PROFILE_KEYS) {
      if (key in bundle.profile) patch[key] = bundle.profile[key]
    }
    const { error } = await supabase.from('profiles').update(patch).eq('id', userId)
    if (error) throw new Error(error.message)
  }

  const local = readBag(userId)
  for (const table of USER_TABLES) {
    const rows = bundle.tables[table] ?? []
    if (rows.length === 0) continue
    const payload = rows.map((row) => owned(userId, row))
    const { error } = await supabase.from(table).upsert(payload)
    if (error) {
      if (!LOCAL_TABLES.has(table)) throw new Error(error.message)
      if (table === 'favorites') {
        local.favorites = rows.map((row) => ({
          id: String(row.id),
          foodItemId: row.food_item_id == null ? null : String(row.food_item_id),
          mealTypeId: row.meal_type_id == null ? null : String(row.meal_type_id),
          name: String(row.name ?? ''),
          portion: Number(row.portion),
          unit: String(row.unit ?? 'g'),
          grams: Number(row.grams),
        }))
      }
      if (table === 'recipe_ingredients') {
        local.ingredients = rows.map((row) => ({
          id: String(row.id),
          recipeId: String(row.recipe_id),
          foodItemId: row.food_item_id == null ? null : String(row.food_item_id),
          name: String(row.name ?? ''),
          grams: Number(row.grams),
        }))
      }
      if (table === 'meal_plans') {
        local.plans = rows.map((row) => ({
          id: String(row.id),
          planDate: String(row.plan_date),
          mealTypeId: String(row.meal_type_id),
          foodItemId: row.food_item_id == null ? null : String(row.food_item_id),
          name: String(row.name ?? ''),
          grams: Number(row.grams),
          portion: row.portion == null ? null : Number(row.portion),
          unit: String(row.unit ?? 'g'),
          kcal: Number(row.kcal),
          proteinG: Number(row.protein_g),
          fatG: Number(row.fat_g),
          carbsG: Number(row.carbs_g),
        }))
      }
      if (table === 'reminders') {
        local.reminders = rows.map((row) => ({
          id: String(row.id),
          time: String(row.time_of_day),
          days: Array.isArray(row.days) ? row.days.map(Number) : [1, 2, 3, 4, 5, 6, 7],
          text: String(row.body ?? ''),
          enabled: Boolean(row.enabled),
        }))
      }
    }
  }
  writeBag(userId, local)
}

export function downloadText(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
