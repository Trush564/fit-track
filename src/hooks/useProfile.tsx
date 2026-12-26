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
import { useAuth } from './useAuth.tsx'
import { useToasts } from './useToasts.tsx'
import { getSupabase } from '../lib/supabase.ts'
import {
  mapProfile,
  profilePatchToRow,
  profileSelect,
  schemaErrorMessage,
} from '../lib/profile.ts'
import type { Profile } from '../types/index.ts'

type ProfileContextValue = {
  profile: Profile | null
  loading: boolean
  error: string | null
  updateProfile: (patch: Partial<Profile>) => Promise<boolean>
  reload: () => Promise<void>
}

const ProfileContext = createContext<ProfileContextValue | null>(null)

async function fetchProfile(userId: string): Promise<Profile> {
  const { data, error } = await getSupabase()
    .from('profiles')
    .select(profileSelect())
    .eq('id', userId)
    .single()

  if (error) throw new Error(schemaErrorMessage(`${error.code} ${error.message}`))
  return mapProfile(data as unknown as Parameters<typeof mapProfile>[0])
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { push } = useToasts()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(Boolean(user))
  const [error, setError] = useState<string | null>(null)
  const queue = useRef(Promise.resolve())
  const profileRef = useRef<Profile | null>(null)
  profileRef.current = profile

  const reload = useCallback(async () => {
    if (!user) {
      setProfile(null)
      setError(null)
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const next = await fetchProfile(user.id)
      setProfile(next)
      setError(null)
    } catch (reason) {
      setProfile(null)
      setError(reason instanceof Error ? reason.message : 'Не вдалося прочитати профіль.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void reload()
  }, [reload])

  const updateProfile = useCallback(
    (patch: Partial<Profile>) => {
      const current = profileRef.current
      if (!current || !user) return Promise.resolve(false)

      const next = { ...current, ...patch }
      profileRef.current = next
      setProfile(next)

      const run = queue.current.then(async () => {
        const { error: saveError } = await getSupabase()
          .from('profiles')
          .update(profilePatchToRow(patch))
          .eq('id', user.id)

        if (saveError) {
          push(schemaErrorMessage(saveError.message), 'err')
          try {
            const fresh = await fetchProfile(user.id)
            profileRef.current = fresh
            setProfile(fresh)
          } catch {
            profileRef.current = current
            setProfile(current)
          }
          return false
        }
        return true
      })

      queue.current = run.then(
        () => undefined,
        () => undefined,
      )
      return run
    },
    [push, user],
  )

  const value = useMemo(
    () => ({ profile, loading, error, updateProfile, reload }),
    [error, loading, profile, reload, updateProfile],
  )

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}

export function useProfile(): ProfileContextValue {
  const context = useContext(ProfileContext)
  if (!context) throw new Error('useProfile поза ProfileProvider')
  return context
}
