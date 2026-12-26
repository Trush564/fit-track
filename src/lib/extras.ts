import type { Favorite, MealPlanItem, RecipeIngredient, Reminder } from '../types/tracking.ts'
import { getSupabase } from './supabase.ts'

export type ExtraBag = {
  favorites: Favorite[]
  ingredients: RecipeIngredient[]
  plans: MealPlanItem[]
  reminders: Reminder[]
  barcodes: Record<string, string>
}

function emptyBag(): ExtraBag {
  return { favorites: [], ingredients: [], plans: [], reminders: [], barcodes: {} }
}

function key(userId: string): string {
  return `ft-extras:${userId}`
}

export function readBag(userId: string): ExtraBag {
  try {
    const raw = localStorage.getItem(key(userId))
    if (!raw) return emptyBag()
    const parsed = JSON.parse(raw) as Partial<ExtraBag>
    return {
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients : [],
      plans: Array.isArray(parsed.plans) ? parsed.plans : [],
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
      barcodes: parsed.barcodes && typeof parsed.barcodes === 'object' ? parsed.barcodes : {},
    }
  } catch {
    return emptyBag()
  }
}

export function writeBag(userId: string, bag: ExtraBag): void {
  localStorage.setItem(key(userId), JSON.stringify(bag))
}

let remoteCache: boolean | null = null
let barcodeCache: boolean | null = null

export async function extrasAreRemote(): Promise<boolean> {
  if (remoteCache != null) return remoteCache
  const { error } = await getSupabase().from('favorites').select('id').limit(1)
  remoteCache = !error
  return remoteCache
}

export async function barcodeColumnExists(): Promise<boolean> {
  if (barcodeCache != null) return barcodeCache
  const { error } = await getSupabase().from('food_items').select('barcode').limit(1)
  barcodeCache = !error
  return barcodeCache
}

export function rememberBarcode(userId: string, foodId: string, barcode: string | null): void {
  const bag = readBag(userId)
  if (barcode) bag.barcodes[foodId] = barcode
  else delete bag.barcodes[foodId]
  writeBag(userId, bag)
}
