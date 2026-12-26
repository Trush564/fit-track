import { useState, type FormEvent } from 'react'
import { getSupabase } from '../../lib/supabase.ts'
import { authErrorMessage } from '../../lib/authErrors.ts'
import { THEME_OPTIONS } from '../../lib/labels.ts'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useLocalAppearance } from '../../hooks/useAppearance.tsx'
import { useToasts } from '../../hooks/useToasts.tsx'
import { Button } from '../ui/Button.tsx'
import { Segmented } from '../ui/Segmented.tsx'
import { TextField } from '../ui/TextField.tsx'

type Mode = 'sign-in' | 'sign-up' | 'forgot'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function AuthScreen() {
  const { configured } = useAuth()
  const { push } = useToasts()
  const { theme, setTheme } = useLocalAppearance()
  const [mode, setMode] = useState<Mode>('sign-in')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const nextErrors: Record<string, string> = {}
    if (!EMAIL_PATTERN.test(email.trim())) nextErrors.email = 'Вкажіть коректну пошту.'
    if (mode !== 'forgot' && password.length < 8) nextErrors.password = 'Пароль від 8 символів.'
    if (mode === 'sign-up' && name.trim().length < 2) nextErrors.name = 'Вкажіть ім’я.'
    if (mode === 'sign-up' && password !== confirm) nextErrors.confirm = 'Паролі не збігаються.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    if (!configured) {
      push('Додайте VITE_SUPABASE_URL і VITE_SUPABASE_ANON_KEY у .env і перезапустіть застосунок.', 'err')
      return
    }

    setPending(true)
    setNotice('')
    try {
      const supabase = getSupabase()
      if (mode === 'sign-in') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) throw error
      } else if (mode === 'sign-up') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { name: name.trim() },
            emailRedirectTo: window.location.origin,
          },
        })
        if (error) throw error
        if (!data.session) {
          setNotice('Акаунт створено. Підтвердіть пошту, а потім увійдіть.')
          setMode('sign-in')
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        })
        if (error) throw error
        setNotice('Якщо акаунт існує, лист для нового пароля вже надіслано.')
      }
    } catch (error) {
      push(authErrorMessage(error), 'err')
    } finally {
      setPending(false)
    }
  }

  const title =
    mode === 'sign-in' ? 'Увійти' : mode === 'sign-up' ? 'Реєстрація' : 'Новий пароль'

  return (
    <main className="auth-wrap">
      <div className="auth-card stack">
        <div>
          <p className="text-sm font-semibold text-accent">Fit Track</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="hint mt-1">
            Облік харчування, тренувань і підтримка в парі або команді. Реєстрація вільна.
          </p>
          {/^\/join\/[A-Z2-9]{8}\/?$/i.test(window.location.pathname) ? (
            <p className="banner mt-3">Увійдіть або створіть акаунт — запрошення залишиться відкритим, а після входу ви зможете спершу налаштувати приватність.</p>
          ) : null}
        </div>

        {!configured ? (
          <p className="banner">
            Ще немає ключів Supabase. Скопіюйте .env.example у .env, вставте URL і anon key, потім
            перезапустіть dev-сервер.
          </p>
        ) : null}
        {notice ? <p className="banner">{notice}</p> : null}

        <Segmented label="Тема" value={theme} options={THEME_OPTIONS} onChange={setTheme} />

        <form className="stack" noValidate onSubmit={onSubmit}>
          {mode === 'sign-up' ? (
            <TextField
              label="Ім’я"
              autoComplete="name"
              value={name}
              error={errors.name}
              onChange={(event) => setName(event.target.value)}
            />
          ) : null}
          <TextField
            label="Електронна пошта"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            error={errors.email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {mode !== 'forgot' ? (
            <TextField
              label="Пароль"
              type="password"
              autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
              value={password}
              error={errors.password}
              onChange={(event) => setPassword(event.target.value)}
            />
          ) : null}
          {mode === 'sign-up' ? (
            <TextField
              label="Пароль ще раз"
              type="password"
              autoComplete="new-password"
              value={confirm}
              error={errors.confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          ) : null}
          <Button type="submit" block disabled={pending}>
            {pending ? 'Зачекайте…' : title}
          </Button>
        </form>

        <div className="flex flex-wrap gap-2">
          {mode !== 'sign-in' ? (
            <Button variant="ghost" onClick={() => setMode('sign-in')}>
              Увійти
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setMode('sign-up')}>
              Створити акаунт
            </Button>
          )}
          {mode !== 'forgot' ? (
            <Button variant="ghost" onClick={() => setMode('forgot')}>
              Забули пароль
            </Button>
          ) : null}
        </div>
      </div>
    </main>
  )
}

export function NewPasswordScreen() {
  const { finishRecovery } = useAuth()
  const { push } = useToasts()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const nextErrors: Record<string, string> = {}
    if (password.length < 8) nextErrors.password = 'Пароль від 8 символів.'
    if (password !== confirm) nextErrors.confirm = 'Паролі не збігаються.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setPending(true)
    try {
      const { error } = await getSupabase().auth.updateUser({ password })
      if (error) throw error
      finishRecovery()
      push('Пароль оновлено.')
    } catch (error) {
      push(authErrorMessage(error), 'err')
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="auth-wrap">
      <form className="auth-card stack" noValidate onSubmit={onSubmit}>
        <div>
          <p className="text-sm font-semibold text-accent">Fit Track</p>
          <h1 className="mt-1 text-2xl font-semibold">Новий пароль</h1>
          <p className="hint mt-1">Оберіть пароль, з яким далі входитимете в акаунт.</p>
        </div>
        <TextField
          label="Новий пароль"
          type="password"
          autoComplete="new-password"
          value={password}
          error={errors.password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <TextField
          label="Пароль ще раз"
          type="password"
          autoComplete="new-password"
          value={confirm}
          error={errors.confirm}
          onChange={(event) => setConfirm(event.target.value)}
        />
        <Button type="submit" block disabled={pending}>
          {pending ? 'Зберігаю…' : 'Зберегти пароль'}
        </Button>
      </form>
    </main>
  )
}
