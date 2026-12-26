import { Suspense, lazy, useState } from 'react'
import { AuthScreen, NewPasswordScreen } from './components/auth/AuthScreen.tsx'
import { AppShell } from './components/layout/AppShell.tsx'
import { Button } from './components/ui/Button.tsx'
import { AppearanceSync } from './hooks/useAppearance.tsx'
import { AuthProvider, useAuth } from './hooks/useAuth.tsx'
import { ProfileProvider, useProfile } from './hooks/useProfile.tsx'
import { TrackerProvider } from './hooks/useTracker.tsx'
import { ToastProvider } from './hooks/useToasts.tsx'
import { isProfileReady } from './lib/profile.ts'
import { getSupabase, isSupabaseConfigured } from './lib/supabase.ts'
import { GroupsPage } from './pages/GroupsPage.tsx'
import { OnboardingPage } from './pages/OnboardingPage.tsx'
import { ProfilePage } from './pages/ProfilePage.tsx'
import { TodayPage } from './pages/TodayPage.tsx'
import type { AppSection } from './types/index.ts'

const DiaryPage = lazy(() => import('./pages/DiaryPage.tsx').then((module) => ({ default: module.DiaryPage })))
const ProgressPage = lazy(() => import('./pages/ProgressPage.tsx').then((module) => ({ default: module.ProgressPage })))

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <ProfileProvider>
          <AppearanceSync />
          <TrackerProvider>
            <Root />
          </TrackerProvider>
        </ProfileProvider>
      </AuthProvider>
    </ToastProvider>
  )
}

function Root() {
  const auth = useAuth()
  const { profile, loading, error } = useProfile()
  const [section, setSection] = useState<AppSection>('today')
  const joinMatch = window.location.pathname.match(/^\/join\/([A-Z2-9]{8})\/?$/i)

  if (auth.loading || (auth.user && loading)) {
    return (
      <main className="splash">
        <p className="hint">Завантаження…</p>
      </main>
    )
  }

  if (auth.recovery) return <NewPasswordScreen />
  if (!auth.user) return <AuthScreen />

  if (error || !profile) {
    return (
      <main className="auth-wrap">
        <section className="auth-card stack">
          <h1 className="text-2xl font-semibold">Профіль недоступний</h1>
          <p>{error ?? 'Не вдалося завантажити профіль.'}</p>
          <Button
            variant="secondary"
            onClick={() => {
              if (isSupabaseConfigured) void getSupabase().auth.signOut()
            }}
          >
            Вийти
          </Button>
        </section>
      </main>
    )
  }

  if (!isProfileReady(profile)) return <OnboardingPage />
  if (joinMatch) {
    return <GroupsPage
      joinCode={decodeURIComponent(joinMatch[1])}
      onJoined={() => {
        window.history.replaceState(null, '', '/')
        setSection('groups')
      }}
    />
  }

  return (
    <AppShell section={section} onSection={setSection}>
      {section === 'today' ? <TodayPage /> : null}
      {section === 'diary' ? <Suspense fallback={<p className="hint">Завантаження щоденника…</p>}><DiaryPage /></Suspense> : null}
      {section === 'progress' ? <Suspense fallback={<p className="hint">Завантаження аналітики…</p>}><ProgressPage /></Suspense> : null}
      {section === 'groups' ? <GroupsPage /> : null}
      {section === 'profile' ? <ProfilePage /> : null}
    </AppShell>
  )
}
