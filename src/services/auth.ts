import {
  browserLocalPersistence,
  browserSessionPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { auth, db } from './firebase'
import type { AppUser, UserRole } from '@/types'

/**
 * Ученики сдают тесты на общих компьютерах и часто не выходят из аккаунта,
 * поэтому их сессия живёт только до закрытия вкладки/браузера (sessionStorage).
 * Персонал остаётся в аккаунте, как раньше (localStorage → IndexedDB).
 * setPersistence переносит уже вошедшего пользователя в новое хранилище.
 */
export async function applySessionPolicy(role: UserRole): Promise<void> {
  await setPersistence(auth, role === 'student' ? browserSessionPersistence : browserLocalPersistence)
}

export async function signIn(email: string, password: string): Promise<AppUser> {
  // До загрузки профиля роль неизвестна: входим «до закрытия вкладки» и
  // переводим персонал в постоянное хранилище, когда роль станет известна.
  // Так ученик не остаётся в localStorage ни на миг, а после ученика в той же
  // вкладке сотрудник не получает его режим.
  await setPersistence(auth, browserSessionPersistence)
  const credential = await signInWithEmailAndPassword(auth, email, password)
  const userDoc = await getDoc(doc(db, 'users', credential.user.uid))
  if (!userDoc.exists()) {
    throw new Error('Пользователь не найден в базе данных')
  }
  const profile = { uid: credential.user.uid, ...userDoc.data() } as AppUser
  await applySessionPolicy(profile.role)
  return profile
}

export async function signOut(): Promise<void> {
  await firebaseSignOut(auth)
}

export async function getUserProfile(uid: string): Promise<AppUser | null> {
  const userDoc = await getDoc(doc(db, 'users', uid))
  if (!userDoc.exists()) return null
  return { uid, ...userDoc.data() } as AppUser
}
