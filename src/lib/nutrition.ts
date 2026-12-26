import { caloriesFromMet } from '../utils/formulas.ts'
import { parseDecimal } from '../utils/numbers.ts'
import type {
  FoodItem,
  FoodLog,
  FoodMeasure,
  FoodUnit,
  Intensity,
} from '../types/tracking.ts'

export function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function newId(): string {
  return crypto.randomUUID()
}

export const INTENSITY_FACTOR: Record<Intensity, number> = {
  low: 0.85,
  moderate: 1,
  high: 1.15,
}

export function unitLabel(unit: string): string {
  if (unit === 'g') return 'г'
  if (unit === 'ml') return 'мл'
  if (unit === 'piece') return 'шт'
  if (unit === 'portion') return 'порц.'
  return unit
}

export function portionChoices(food: FoodItem): Array<{ unit: string; label: string }> {
  const choices = [
    { unit: 'g', label: 'г' },
    { unit: 'ml', label: 'мл' },
  ]
  if (food.servingGrams) {
    choices.push({ unit: 'piece', label: 'шт' }, { unit: 'portion', label: 'порція' })
  }
  for (const measure of food.measures) {
    choices.push({ unit: measure.id, label: measure.name })
  }
  return choices
}

export function macrosForGrams(
  food: Pick<FoodItem, 'kcalPer100g' | 'proteinPer100g' | 'fatPer100g' | 'carbsPer100g'>,
  grams: number,
) {
  const factor = grams / 100
  return {
    kcal: round2(food.kcalPer100g * factor),
    proteinG: round2(food.proteinPer100g * factor),
    fatG: round2(food.fatPer100g * factor),
    carbsG: round2(food.carbsPer100g * factor),
  }
}

export function gramsForPortion(food: FoodItem, portion: number, unit: string): number | null {
  if (!(portion > 0)) return null
  if (unit === 'g' || unit === 'ml') return round2(portion)
  if (unit === 'piece' || unit === 'portion') {
    if (!food.servingGrams) return null
    return round2(portion * food.servingGrams)
  }
  const measure = food.measures.find((item) => item.id === unit || item.name === unit)
  if (!measure) return null
  return round2(portion * measure.grams)
}

export function buildPortion(food: FoodItem, portion: number, unit: string) {
  const grams = gramsForPortion(food, portion, unit)
  if (grams == null) return null
  return { grams, portion: round2(portion), unit, ...macrosForGrams(food, grams) }
}

export function scaleLog(log: FoodLog, grams: number) {
  const ratio = log.grams > 0 ? grams / log.grams : 0
  return {
    grams: round2(grams),
    portion: log.portion == null ? null : round2(log.portion * ratio),
    kcal: round2(log.kcal * ratio),
    proteinG: round2(log.proteinG * ratio),
    fatG: round2(log.fatG * ratio),
    carbsG: round2(log.carbsG * ratio),
  }
}

export function recipePer100g(
  items: Array<{
    grams: number
    kcalPer100g: number
    proteinPer100g: number
    fatPer100g: number
    carbsPer100g: number
  }>,
  yieldGrams: number,
) {
  const totals = items.reduce(
    (acc, item) => {
      const factor = item.grams / 100
      acc.grams += item.grams
      acc.kcal += item.kcalPer100g * factor
      acc.protein += item.proteinPer100g * factor
      acc.fat += item.fatPer100g * factor
      acc.carbs += item.carbsPer100g * factor
      return acc
    },
    { grams: 0, kcal: 0, protein: 0, fat: 0, carbs: 0 },
  )
  if (!(yieldGrams > 0)) return null
  const scale = 100 / yieldGrams
  return {
    rawGrams: round2(totals.grams),
    yieldGrams: round2(yieldGrams),
    kcalPer100g: round2(totals.kcal * scale),
    proteinPer100g: round2(totals.protein * scale),
    fatPer100g: round2(totals.fat * scale),
    carbsPer100g: round2(totals.carbs * scale),
    totalKcal: round2(totals.kcal),
    totalProtein: round2(totals.protein),
    totalFat: round2(totals.fat),
    totalCarbs: round2(totals.carbs),
  }
}

export function estimateWorkoutKcal(input: {
  met: number | null
  kcalPerMin: number | null
  weightKg: number | null
  durationMin: number
  intensity: Intensity
}): number | null {
  if (!(input.durationMin > 0)) return null
  const factor = INTENSITY_FACTOR[input.intensity]
  if (input.kcalPerMin != null && input.kcalPerMin > 0) {
    return Math.round(input.kcalPerMin * input.durationMin * factor)
  }
  if (input.met != null && input.met > 0 && input.weightKg != null && input.weightKg > 0) {
    return caloriesFromMet({
      met: input.met * factor,
      weightKg: input.weightKg,
      durationMin: input.durationMin,
    })
  }
  return null
}

export type FoodDraft = {
  name: string
  brand: string
  barcode: string
  kcal: string
  protein: string
  fat: string
  carbs: string
  defaultUnit: FoodUnit
  servingGrams: string
  measures: FoodMeasure[]
}

export function emptyFoodDraft(): FoodDraft {
  return {
    name: '',
    brand: '',
    barcode: '',
    kcal: '',
    protein: '',
    fat: '',
    carbs: '',
    defaultUnit: 'g',
    servingGrams: '',
    measures: [],
  }
}

export function parseFoodDraft(
  draft: FoodDraft,
):
  | {
      ok: true
      value: {
        name: string
        brand: string | null
        barcode: string | null
        kcalPer100g: number
        proteinPer100g: number
        fatPer100g: number
        carbsPer100g: number
        defaultUnit: FoodUnit
        servingGrams: number | null
        measures: FoodMeasure[]
      }
    }
  | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const name = draft.name.trim()
  if (name.length < 1 || name.length > 120) errors.name = 'Назва від 1 до 120 символів.'
  const brand = draft.brand.trim()
  if (brand.length > 80) errors.brand = 'Бренд до 80 символів.'
  const barcode = draft.barcode.trim()
  if (barcode && !/^\d{8,14}$/.test(barcode)) errors.barcode = 'Штрихкод — 8–14 цифр.'

  const kcal = parseDecimal(draft.kcal)
  const protein = parseDecimal(draft.protein)
  const fat = parseDecimal(draft.fat)
  const carbs = parseDecimal(draft.carbs)
  if (kcal == null || kcal < 0) errors.kcal = 'Вкажіть калорії на 100 г.'
  if (protein == null || protein < 0) errors.protein = 'Вкажіть білки на 100 г.'
  if (fat == null || fat < 0) errors.fat = 'Вкажіть жири на 100 г.'
  if (carbs == null || carbs < 0) errors.carbs = 'Вкажіть вуглеводи на 100 г.'

  const needsServing = draft.defaultUnit === 'piece' || draft.defaultUnit === 'portion'
  const serving = parseDecimal(draft.servingGrams)
  if (needsServing && (serving == null || serving <= 0)) {
    errors.servingGrams = 'Для штук і порцій вкажіть вагу однієї порції в грамах.'
  }
  if (!needsServing && draft.servingGrams.trim() && (serving == null || serving <= 0)) {
    errors.servingGrams = 'Вага порції має бути більшою за нуль.'
  }

  const measures: FoodMeasure[] = []
  for (const measure of draft.measures) {
    const measureName = measure.name.trim()
    if (!measureName || !(measure.grams > 0)) {
      errors.measures = 'У кожної власної міри мають бути назва і вага в грамах.'
      break
    }
    measures.push({ id: measure.id || newId(), name: measureName, grams: round2(measure.grams) })
  }

  if (Object.keys(errors).length > 0 || kcal == null || protein == null || fat == null || carbs == null) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    value: {
      name,
      brand: brand || null,
      barcode: barcode || null,
      kcalPer100g: round2(kcal),
      proteinPer100g: round2(protein),
      fatPer100g: round2(fat),
      carbsPer100g: round2(carbs),
      defaultUnit: draft.defaultUnit,
      servingGrams: serving != null && serving > 0 ? round2(serving) : null,
      measures,
    },
  }
}

export function draftFromFood(food: FoodItem): FoodDraft {
  return {
    name: food.name,
    brand: food.brand ?? '',
    barcode: food.barcode ?? '',
    kcal: String(food.kcalPer100g),
    protein: String(food.proteinPer100g),
    fat: String(food.fatPer100g),
    carbs: String(food.carbsPer100g),
    defaultUnit: food.defaultUnit,
    servingGrams: food.servingGrams == null ? '' : String(food.servingGrams),
    measures: food.measures.map((measure) => ({ ...measure })),
  }
}
