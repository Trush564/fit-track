export function authErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  const text = raw.toLowerCase()

  if (text.includes('invalid login') || text.includes('invalid credentials')) {
    return 'Невірна пошта або пароль.'
  }
  if (text.includes('already registered') || text.includes('already been registered')) {
    return 'Ця пошта вже зареєстрована. Спробуйте увійти.'
  }
  if (text.includes('email not confirmed')) {
    return 'Спочатку підтвердіть пошту. Лист уже мав прийти.'
  }
  if (text.includes('password') && (text.includes('short') || text.includes('least') || text.includes('weak'))) {
    return 'Пароль надто короткий або простий. Мінімум 8 символів.'
  }
  if (text.includes('unable to validate email') || text.includes('invalid email')) {
    return 'Перевірте формат пошти.'
  }
  if (text.includes('rate limit') || text.includes('too many')) {
    return 'Забагато спроб. Зачекайте кілька хвилин.'
  }
  if (text.includes('fetch') || text.includes('network') || text.includes('failed to fetch')) {
    return 'Немає зв’язку з Supabase. Перевірте інтернет і ключі в .env.'
  }
  return 'Не вдалося виконати дію. Спробуйте ще раз.'
}
