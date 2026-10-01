import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/services/firebase'
import { signIn as authSignIn, signOut as authSignOut, getUserProfile } from '@/services/auth'
import type { AppUser } from '@/types'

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
      setUser(profile)
      setLoading(false)
    })
    return unsubscribe
  }, [])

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
