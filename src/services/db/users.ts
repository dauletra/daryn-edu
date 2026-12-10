import {
  collection,
  doc,
  updateDoc,
  getDocs,
  getDoc,
  query,
  where,
  documentId,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from '@/services/firebase'
import type { AppUser, AdminUser, ModeratorUser, StudentUser, Class } from '@/types'
import { generateEmailFromName, generatePassword } from '@/utils/transliterate'
import { getDocsByIds } from './byIds'

// Overloads: callers passing a role get the precise narrowed array type.
export function getUsers(): Promise<AppUser[]>
export function getUsers(role: 'student'): Promise<StudentUser[]>
export function getUsers(role: 'moderator'): Promise<ModeratorUser[]>
export function getUsers(role: 'admin'): Promise<AdminUser[]>
export async function getUsers(role?: string): Promise<AppUser[]> {
  const q = role
    ? query(collection(db, 'users'), where('role', '==', role))
    : query(collection(db, 'users'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() }) as AppUser)
}

/** Пользователи по списку uid — вместо getUsers('student'), когда нужны ученики одного класса или теста. */
export function getUsersByIds(uids: readonly string[]): Promise<AppUser[]>
export function getUsersByIds(uids: readonly string[], role: 'student'): Promise<StudentUser[]>
export async function getUsersByIds(uids: readonly string[], role?: 'student'): Promise<AppUser[]> {
  const users = await getDocsByIds(
    'users',
    uids,
    (uid, data) => ({ uid, ...data }) as AppUser,
  )
  return role ? users.filter((u) => u.role === role) : users
}

export async function getUser(uid: string): Promise<AppUser | null> {
  const docSnap = await getDoc(doc(db, 'users', uid))
  if (!docSnap.exists()) return null
  return { uid: docSnap.id, ...docSnap.data() } as AppUser
}

// Accounts are created, deleted and re-passworded by Cloud Functions (Admin SDK):
// the client can't create Auth users, and passwords live in credentials/{uid},
// readable by admins only.

const createModeratorCallable = httpsCallable<
  { name: string; email: string; password: string },
  { uid: string }
>(functions, 'createModerator')

const createStudentsCallable = httpsCallable<
  { classId: string; students: { name: string; email: string; password: string }[] },
  { created: { uid: string; name: string; email: string; password: string }[]; errors: string[] }
>(functions, 'createStudents', { timeout: 300000 })

const resetStudentPasswordCallable = httpsCallable<{ uid: string }, { password: string }>(
  functions, 'resetStudentPassword'
)

const deleteStudentsCallable = httpsCallable<{ uids: string[] }, { deleted: number }>(
  functions, 'deleteStudents', { timeout: 300000 }
)

export async function createModerator(name: string, email: string, password: string): Promise<string> {
  const res = await createModeratorCallable({ name, email, password })
  return res.data.uid
}

export async function toggleModeratorStatus(uid: string, disabled: boolean): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { disabled })
}

/** New password for a student. Shown once; admins can see it later. */
export async function resetStudentPassword(uid: string): Promise<string> {
  const res = await resetStudentPasswordCallable({ uid })
  return res.data.password
}

/**
 * Stored passwords of the given students (admins only — rules refuse others).
 * Students created before credentials/{uid} existed still have plainPassword
 * until the one-time nightly migration moves it.
 */
export async function getStudentPasswords(uids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (let i = 0; i < uids.length; i += 30) {
    const chunk = uids.slice(i, i + 30)
    const snap = await getDocs(query(collection(db, 'credentials'), where(documentId(), 'in', chunk)))
    snap.docs.forEach((d) => {
      const p: unknown = d.data().password
      if (typeof p === 'string') out.set(d.id, p)
    })
  }
  return out
}

export async function createStudentsBulk(
  names: string[],
  classId: string
): Promise<{ created: { name: string; email: string; password: string }[]; errors: string[]; skipped: string[] }> {
  const created: { name: string; email: string; password: string }[] = []
  const errors: string[] = []
  const skipped: string[] = []

  // Get existing students in this class to check for duplicates by name
  const classDoc = await getDoc(doc(db, 'classes', classId))
  const classData = classDoc.exists() ? (classDoc.data() as Omit<Class, 'id'>) : null
  const existingStudentIds: string[] = classData?.studentIds ?? []

  const existingNames = new Set<string>()
  if (existingStudentIds.length > 0) {
    // Fetch in chunks of 30 (Firestore 'in' limit)
    for (let i = 0; i < existingStudentIds.length; i += 30) {
      const chunk = existingStudentIds.slice(i, i + 30)
      const snap = await getDocs(query(collection(db, 'users'), where('__name__', 'in', chunk)))
      snap.docs.forEach((d) => {
        const data = d.data() as Omit<AppUser, 'uid'>
        existingNames.add(data.name.replace(/\s+/g, ' ').toLowerCase().trim())
      })
    }
  }

  const toCreate: { name: string; email: string; password: string }[] = []
  let emailIndex = 0
  for (let i = 0; i < names.length; i++) {
    // При вставке из Excel между фамилией и именем приходит таб — приводим к одному пробелу
    const fullName = names[i].replace(/\s+/g, ' ').trim()
    if (!fullName) continue

    // Already in the class, or repeated in this input
    if (existingNames.has(fullName.toLowerCase())) {
      skipped.push(fullName)
      continue
    }
    existingNames.add(fullName.toLowerCase())

    emailIndex++
    const parts = fullName.split(/\s+/)
    const surname = parts[0] || ''
    const firstName = parts.slice(1).join(' ') || surname
    toCreate.push({
      name: fullName,
      email: generateEmailFromName(surname, firstName, emailIndex),
      password: generatePassword(),
    })
  }

  // The server creates at most 100 per call
  for (let i = 0; i < toCreate.length; i += 100) {
    try {
      const res = await createStudentsCallable({ classId, students: toCreate.slice(i, i + 100) })
      created.push(...res.data.created.map(({ name, email, password }) => ({ name, email, password })))
      errors.push(...res.data.errors)
    } catch (err) {
      errors.push(...toCreate.slice(i, i + 100).map((s) => `${s.name}: ${err instanceof Error ? err.message : 'қате'}`))
    }
  }

  return { created, errors, skipped }
}

export async function updateUser(uid: string, data: { name?: string; classId?: string }): Promise<void> {
  await updateDoc(doc(db, 'users', uid), data)
}

/** Students with their results, passwords and class membership (server-side). */
export async function deleteStudents(uids: string[]): Promise<void> {
  for (let i = 0; i < uids.length; i += 500) {
    await deleteStudentsCallable({ uids: uids.slice(i, i + 500) })
  }
}
