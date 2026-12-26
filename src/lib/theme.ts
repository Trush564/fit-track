import type { ThemePreference } from '../types/index.ts'

export const THEME_STORAGE_KEY = 'fit-track-theme'
export const COMPACT_STORAGE_KEY = 'fit-track-compact'
export const APPEARANCE_EVENT = 'fit-track-appearance'

export function readStoredTheme(): ThemePreference {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY)
    if (value === 'light' || value === 'dark' || value === 'system') return value
  } catch {
    /* приватний режим */
  }
  return 'system'
}

export function readStoredCompact(): boolean {
  try {
    return localStorage.getItem(COMPACT_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function storeAppearance(theme: ThemePreference, compact: boolean): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
    localStorage.setItem(COMPACT_STORAGE_KEY, compact ? '1' : '0')
  } catch {
    /* приватний режим */
  }
  window.dispatchEvent(new Event(APPEARANCE_EVENT))
}

export function applyAppearance(theme: ThemePreference, compact: boolean): void {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const dark = theme === 'dark' || (theme === 'system' && prefersDark)
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.dataset.compact = compact ? 'true' : 'false'
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#0f1412' : '#f3f6f4')
}
