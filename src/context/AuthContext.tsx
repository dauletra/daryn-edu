import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/services/firebase'
import {
  applySessionPolicy,
  signIn as authSignIn,
  signOut as authSignOut,
  getUserProfile,
} from '@/services/auth'
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus'
import type { AppUser } from '@/types'

/** Re-read the profile (class, role, blocked flag) at most this often when the user returns to the tab. */
const PROFILE_REFRESH_INTERVAL_MS = 5 * 60_000

interface AuthContextType {
  user: AppUser | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | null>(null)

const BLOCKED_MESSAGE = 'Сіздің аккаунтыңыз бұғатталған. Әкімшіге хабарласыңыз.'

const isBlocked = (profile: AppUser | null): boolean =>
  profile?.role === 'moderator' && !!profile.disabled

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Profile loads are async: ignore a result if a newer auth event arrived meanwhile.
    let latestEvent = 0
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const event = ++latestEvent
      let profile: AppUser | null = null
      if (firebaseUser) {
        try {
          profile = await getUserProfile(firebaseUser.uid)
        } catch {
          // Treat as signed out instead of hanging on the loading spinner
          profile = null
        }
      }
      if (event !== latestEvent) return
      if (isBlocked(profile)) {
        // Restored session of a moderator blocked after their last sign-in
        profile = null
        authSignOut().catch(() => {})
      }
      if (profile?.role === 'student') {
        // Ученик, вошедший до появления этой политики, хранится в localStorage:
        // переносим в sessionStorage, чтобы закрытие браузера его выводило.
        applySessionPolicy('student').catch(() => {})
      }
      setUser(profile)
      setLoading(false)
    })
    return unsubscribe
  }, [])

  // Picks up changes made by an admin/moderator while the tab stayed open
  // (student moved to another class, moderator blocked) without a manual reload.
  const refreshProfile = useCallback(async () => {
    const uid = auth.currentUser?.uid
    if (!uid) return
    let profile: AppUser | null
    try {
      profile = await getUserProfile(uid)
    } catch {
      return // network error — keep the current profile
    }
    if (auth.currentUser?.uid !== uid) return
    if (!profile || isBlocked(profile)) {
      // Account deleted or blocked
      setUser(null)
      authSignOut().catch(() => {})
      return
    }
    // Same object when nothing changed — no re-render of the whole app
    setUser((prev) => (JSON.stringify(prev) === JSON.stringify(profile) ? prev : profile))
  }, [])

  useRefreshOnFocus(() => void refreshProfile(), PROFILE_REFRESH_INTERVAL_MS, !!user)

  const signIn = async (email: string, password: string) => {
    const profile = await authSignIn(email, password)
    if (isBlocked(profile)) {
      await authSignOut()
      throw new Error(BLOCKED_MESSAGE)
    }
    setUser(profile)
  }

  const signOut = async () => {
    await authSignOut()
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
