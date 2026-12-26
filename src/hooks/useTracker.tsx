import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { checkReminders } from '../lib/reminders.ts'
import { friendlyDbError, loadTracker, type TrackerBundle } from '../lib/trackingDb.ts'
import { notifyTrackerChanged } from '../lib/trackerEvents.ts'
import { readWaterGoal, writeWaterGoal } from '../lib/waterGoal.ts'
import { useAuth } from './useAuth.tsx'
import { useToasts } from './useToasts.tsx'
import type { ComposerSeed, QuickKind } from '../types/tracking.ts'
import { todayInKyiv } from '../utils/dates.ts'
import { cacheTracker, cachedTracker, flushOfflineQueue, pendingOfflineCount } from '../lib/offlineQueue.ts'

const EMPTY: TrackerBundle = {
  extrasLocal: false,
  meals: [],
  foods: [],
  logs: [],
  favorites: [],
  ingredients: [],
  plans: [],
  workoutTypes: [],
  workouts: [],
  measurementTypes: [],
  measurementLogs: [],
  presets: [],
  metrics: [],
  tags: [],
  reminders: [],
}

type TrackerContextValue = TrackerBundle & {
  userId: string
  date: string
  today: string
  setDate: (date: string) => void
  loading: boolean
  error: string | null
  offlinePending: number
  isOnline: boolean
  waterGoalMl: number
  setWaterGoal: (amountMl: number) => void
  quick: QuickKind | null
  quickMealId: string | null
  composerSeed: ComposerSeed | null
  openQuick: (kind: QuickKind, mealTypeId?: string, options?: { today?: boolean }) => void
  openFood: (mealTypeId?: string, seed?: ComposerSeed | null) => void
  closeQuick: () => void
  run: (action: () => Promise<void>, ok?: string) => Promise<boolean>
  reload: () => Promise<void>
}

const TrackerContext = createContext<TrackerContextValue | null>(null)

export function TrackerProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { push } = useToasts()
  const [date, setDate] = useState(todayInKyiv)
  const [bundle, setBundle] = useState<TrackerBundle>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [offlinePending, setOfflinePending] = useState(0)
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [waterGoalMl, setWaterGoalState] = useState(readWaterGoal)
  const [quick, setQuick] = useState<QuickKind | null>(null)
  const [quickMealId, setQuickMealId] = useState<string | null>(null)
  const [composerSeed, setComposerSeed] = useState<ComposerSeed | null>(null)
  const request = useRef(0)

  const reload = useCallback(async () => {
    if (!user) return
    const token = ++request.current
    try {
      const next = await loadTracker(user.id, date)
      if (token !== request.current) return
      cacheTracker(user.id, next)
      setBundle(next)
      setError(null)
    } catch (reason) {
      if (token !== request.current) return
      const cached = cachedTracker(user.id)
      if (cached) {
        setBundle(cached)
        setError(null)
      } else {
        setError(reason instanceof Error ? reason.message : 'Не вдалося завантажити щоденник.')
      }
    } finally {
      setOfflinePending(pendingOfflineCount(user.id))
      if (token === request.current) setLoading(false)
    }
  }, [date, user])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!user) return
    const refresh = () => setOfflinePending(pendingOfflineCount(user.id))
    const online = () => {
      setIsOnline(true)
      void flushOfflineQueue(user.id).then(() => {
        refresh()
        return reload()
      }).catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : 'Не вдалося синхронізувати офлайн-записи.')
      })
    }
    const offline = () => setIsOnline(false)
    window.addEventListener('ft-offline-queue', refresh)
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    refresh()
    if (navigator.onLine) void flushOfflineQueue(user.id).then(refresh).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : 'Не вдалося синхронізувати офлайн-записи.')
    })
    return () => {
      window.removeEventListener('ft-offline-queue', refresh)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
    }
  }, [reload, user])

  useEffect(() => {
    const tick = () => {
      void checkReminders(bundle.reminders)
    }
    tick()
    const id = window.setInterval(tick, 20_000)
    return () => window.clearInterval(id)
  }, [bundle.reminders])

  const run = useCallback(
    async (action: () => Promise<void>, ok?: string) => {
      try {
        await action()
        notifyTrackerChanged()
        await reload()
        if (ok) push(ok)
        return true
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : 'Не вдалося зберегти.'
        push(friendlyDbError(message), 'err')
        return false
      }
    },
    [push, reload],
  )

  const openQuick = useCallback((kind: QuickKind, mealTypeId?: string, options?: { today?: boolean }) => {
    if (options?.today) setDate(todayInKyiv())
    setQuickMealId(mealTypeId ?? null)
    setComposerSeed(null)
    setQuick(kind)
  }, [])

  const openFood = useCallback((mealTypeId?: string, seed?: ComposerSeed | null) => {
    setQuickMealId(mealTypeId ?? null)
    setComposerSeed(seed ?? null)
    setQuick('food')
  }, [])

  const closeQuick = useCallback(() => {
    setQuick(null)
    setQuickMealId(null)
    setComposerSeed(null)
  }, [])

  const setWaterGoal = useCallback((amountMl: number) => {
    writeWaterGoal(amountMl)
    setWaterGoalState(amountMl)
    notifyTrackerChanged()
  }, [])

  const value = useMemo<TrackerContextValue>(
    () => ({
      ...bundle,
      userId: user?.id ?? '',
      date,
      today: todayInKyiv(),
      setDate,
      loading,
      error,
      offlinePending,
      isOnline,
      waterGoalMl,
      setWaterGoal,
      quick,
      quickMealId,
      composerSeed,
      openQuick,
      openFood,
      closeQuick,
      run,
      reload,
    }),
    [
      bundle,
      closeQuick,
      composerSeed,
      date,
      error,
      loading,
      offlinePending,
      isOnline,
      openFood,
      openQuick,
      quick,
      quickMealId,
      reload,
      run,
      user?.id,
      waterGoalMl,
      setWaterGoal,
    ],
  )

  return <TrackerContext.Provider value={value}>{children}</TrackerContext.Provider>
}

export function useTracker(): TrackerContextValue {
  const context = useContext(TrackerContext)
  if (!context) throw new Error('useTracker поза TrackerProvider')
  return context
}
