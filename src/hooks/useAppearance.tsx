import { useEffect, useState } from 'react'
import { useProfile } from './useProfile.tsx'
import {
  APPEARANCE_EVENT,
  applyAppearance,
  readStoredCompact,
  readStoredTheme,
  storeAppearance,
} from '../lib/theme.ts'
import type { ThemePreference } from '../types/index.ts'

export function AppearanceSync() {
  const { profile } = useProfile()
  const [, setTick] = useState(0)

  useEffect(() => {
    const sync = () => setTick((value) => value + 1)
    window.addEventListener(APPEARANCE_EVENT, sync)
    return () => window.removeEventListener(APPEARANCE_EVENT, sync)
  }, [])

  const theme = profile?.theme ?? readStoredTheme()
  const compact = profile?.compactMode ?? readStoredCompact()

  useEffect(() => {
    applyAppearance(theme, compact)
    if (!profile) return
    storeAppearance(profile.theme, profile.compactMode)
  }, [compact, profile, theme])

  useEffect(() => {
    if (theme !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyAppearance('system', compact)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [compact, theme])

  return null
}

export function useLocalAppearance(): {
  theme: ThemePreference
  setTheme: (theme: ThemePreference) => void
} {
  const [theme, setThemeState] = useState<ThemePreference>(() => readStoredTheme())

  function setTheme(next: ThemePreference) {
    setThemeState(next)
    storeAppearance(next, readStoredCompact())
    applyAppearance(next, readStoredCompact())
  }

  return { theme, setTheme }
}
