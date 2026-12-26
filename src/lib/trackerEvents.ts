const listeners = new Set<() => void>()

export function notifyTrackerChanged(): void {
  for (const listener of listeners) listener()
}

export function subscribeTracker(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
