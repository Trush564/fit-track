const KEY = 'ft-water-goal'

export function readWaterGoal(): number {
  const raw = localStorage.getItem(KEY)
  const value = raw == null ? 2000 : Number(raw)
  if (!Number.isFinite(value) || value <= 0) return 2000
  return Math.round(value)
}

export function writeWaterGoal(amountMl: number): void {
  localStorage.setItem(KEY, String(Math.round(amountMl)))
}
