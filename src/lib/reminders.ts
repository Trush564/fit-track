import type { Reminder } from '../types/tracking.ts'
import { isoWeekday, kyivTime, todayInKyiv } from '../utils/dates.ts'

const fired = new Set<string>()

export async function checkReminders(reminders: Reminder[]): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const today = todayInKyiv()
  const time = kyivTime()
  const weekday = isoWeekday(today)
  for (const reminder of reminders) {
    if (!reminder.enabled || reminder.time !== time || !reminder.days.includes(weekday)) continue
    const key = `${reminder.id}:${today}:${time}`
    if (fired.has(key)) continue
    fired.add(key)
    try {
      new Notification('Fit Track', { body: reminder.text })
    } catch {
      // Браузер може відхилити сповіщення без відкритої вкладки. Нагадування лишається в списку.
    }
  }
}

export async function requestReminderPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.requestPermission()
}
