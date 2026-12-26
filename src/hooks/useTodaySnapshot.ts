import { useEffect, useState } from 'react'
import { getSupabase, isSupabaseConfigured } from '../lib/supabase.ts'
import { todayInKyiv } from '../utils/dates.ts'

export type TodaySnapshot = {
  today: string
  foodCount: number
  consumedKcal: number
  burnedKcal: number
  waterMl: number | null
  weightKg: number | null
  measurementCount: number
  loaded: boolean
}

const EMPTY: TodaySnapshot = {
  today: todayInKyiv(),
  foodCount: 0,
  consumedKcal: 0,
  burnedKcal: 0,
  waterMl: null,
  weightKg: null,
  measurementCount: 0,
  loaded: false,
}

function asNumber(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : 0
}

export function useTodaySnapshot(userId: string | undefined): TodaySnapshot {
  const [snapshot, setSnapshot] = useState<TodaySnapshot>(EMPTY)

  useEffect(() => {
    if (!userId || !isSupabaseConfigured) return

    let cancelled = false
    const today = todayInKyiv()

    async function load() {
      const supabase = getSupabase()
      const [food, workouts, metrics, measurements] = await Promise.all([
        supabase.from('food_logs').select('kcal').eq('user_id', userId).eq('log_date', today),
        supabase.from('workouts').select('kcal_burned').eq('user_id', userId).eq('log_date', today),
        supabase
          .from('daily_metrics')
          .select('water_ml, weight_kg')
          .eq('user_id', userId)
          .eq('log_date', today)
          .maybeSingle(),
        supabase
          .from('measurement_logs')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId)
          .eq('log_date', today),
      ])

      if (cancelled) return

      const foodRows = food.data ?? []
      setSnapshot({
        today,
        foodCount: foodRows.length,
        consumedKcal: foodRows.reduce((sum, row) => sum + asNumber(row.kcal), 0),
        burnedKcal: (workouts.data ?? []).reduce((sum, row) => sum + asNumber(row.kcal_burned), 0),
        waterMl: metrics.data ? asNumber(metrics.data.water_ml) : null,
        weightKg:
          metrics.data?.weight_kg == null ? null : asNumber(metrics.data.weight_kg),
        measurementCount: measurements.count ?? 0,
        loaded: true,
      })
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [userId])

  return snapshot
}
