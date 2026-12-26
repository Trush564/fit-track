import type { DailyMetric, FoodLog, MeasurementLog, Workout } from '../types/tracking.ts'
import type { TrackerBundle } from './trackingDb.ts'
import { getSupabase } from './supabase.ts'

type Optimistic =
  | { kind: 'food'; value: FoodLog }
  | { kind: 'workout'; value: Workout }
  | { kind: 'measurement'; value: MeasurementLog }
  | { kind: 'daily'; value: DailyMetric }

export type OfflineOperation = {
  id: string
  table: 'food_logs' | 'workouts' | 'measurement_logs' | 'daily_metrics'
  row: Record<string, unknown>
  conflict: string
  optimistic: Optimistic
}

type OfflineState = { bundle: TrackerBundle | null; queue: OfflineOperation[] }

function storageKey(userId: string): string {
  return `ft-offline:${userId}`
}

function readState(userId: string): OfflineState {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return { bundle: null, queue: [] }
    const parsed = JSON.parse(raw) as Partial<OfflineState>
    return {
      bundle: parsed.bundle ?? null,
      queue: Array.isArray(parsed.queue) ? parsed.queue : [],
    }
  } catch {
    return { bundle: null, queue: [] }
  }
}

function writeState(userId: string, state: OfflineState): void {
  localStorage.setItem(storageKey(userId), JSON.stringify(state))
}

function applyOptimistic(bundle: TrackerBundle, optimistic: Optimistic): TrackerBundle {
  if (optimistic.kind === 'food') {
    return { ...bundle, logs: [...bundle.logs.filter((item) => item.id !== optimistic.value.id), optimistic.value] }
  }
  if (optimistic.kind === 'workout') {
    return { ...bundle, workouts: [...bundle.workouts.filter((item) => item.id !== optimistic.value.id), optimistic.value] }
  }
  if (optimistic.kind === 'measurement') {
    return { ...bundle, measurementLogs: [...bundle.measurementLogs.filter((item) => item.id !== optimistic.value.id), optimistic.value] }
  }
  return {
    ...bundle,
    metrics: [...bundle.metrics.filter((item) => item.logDate !== optimistic.value.logDate), optimistic.value],
  }
}

export function cacheTracker(userId: string, bundle: TrackerBundle): void {
  const state = readState(userId)
  writeState(userId, { ...state, bundle })
}

export function cachedTracker(userId: string): TrackerBundle | null {
  const state = readState(userId)
  if (!state.bundle) return null
  return state.queue.reduce((bundle, operation) => applyOptimistic(bundle, operation.optimistic), state.bundle)
}

export function cachedMetric(userId: string, date: string): DailyMetric | null {
  return cachedTracker(userId)?.metrics.find((metric) => metric.logDate === date) ?? null
}

export function queueOfflineWrite(userId: string, operation: Omit<OfflineOperation, 'id'>): void {
  const state = readState(userId)
  writeState(userId, {
    ...state,
    queue: [...state.queue, { ...operation, id: crypto.randomUUID() }],
  })
  window.dispatchEvent(new Event('ft-offline-queue'))
}

export function pendingOfflineCount(userId: string): number {
  return readState(userId).queue.length
}

export async function flushOfflineQueue(userId: string): Promise<number> {
  if (!navigator.onLine) return pendingOfflineCount(userId)
  const state = readState(userId)
  for (const operation of state.queue) {
    const { error } = await getSupabase().from(operation.table)
      .upsert(operation.row, { onConflict: operation.conflict })
    if (error) throw new Error(`Не вдалося синхронізувати ${operation.table}: ${error.message}`)
    state.queue = state.queue.filter((item) => item.id !== operation.id)
    writeState(userId, state)
  }
  window.dispatchEvent(new Event('ft-offline-queue'))
  return state.queue.length
}

export function isNetworkError(message: string): boolean {
  return !navigator.onLine || /failed to fetch|network|offline|load failed|connection|fetch failed/i.test(message)
}
