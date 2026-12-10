import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  writeBatch,
  arrayUnion,
  arrayRemove,
  query,
  where,
  runTransaction,
} from 'firebase/firestore'
import { db } from '@/services/firebase'
import type { Class, Test } from '@/types'
import type { ClassTestChange } from '@/utils/variants'
import { getCurrentAcademicYear } from '@/utils/academicYear'
import { getTestsByIds } from './tests'

export async function getClasses(): Promise<Class[]> {
  const snap = await getDocs(collection(db, 'classes'))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Class)
}

/**
 * Gives classes a variant and takes away their other variants of the same test, in one
 * transaction: reads each class fresh (1 read per class), so a test someone else assigned
 * meanwhile is kept.
 */
export async function applyClassTestChanges(changes: ClassTestChange[]): Promise<void> {
  if (changes.length === 0) return
  // Several subjects of one class → one write of that class
  const byClass = new Map<string, { add: string[]; remove: Set<string> }>()
  for (const c of changes) {
    const entry = byClass.get(c.classId) ?? { add: [], remove: new Set<string>() }
    if (c.addId) entry.add.push(c.addId)
    c.removeIds.forEach((id) => entry.remove.add(id))
    byClass.set(c.classId, entry)
  }
  const classIds = [...byClass.keys()]
  await runTransaction(db, async (tx) => {
    const refs = classIds.map((id) => doc(db, 'classes', id))
    const snaps = await Promise.all(refs.map((r) => tx.get(r)))
    snaps.forEach((snap, i) => {
      if (!snap.exists()) return
      const { add, remove } = byClass.get(classIds[i])!
      const current = (snap.data().assignedTests as string[] | undefined) ?? []
      const next = current.filter((id) => !remove.has(id))
      for (const id of add) if (!next.includes(id)) next.push(id)
      tx.update(refs[i], { assignedTests: next })
    })
  })
}

/** Classes the test is assigned to: only those, not the whole school. */
export async function getClassesByTest(testId: string): Promise<Class[]> {
  const snap = await getDocs(query(collection(db, 'classes'), where('assignedTests', 'array-contains', testId)))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Class)
}

export async function getClass(classId: string): Promise<Class | null> {
  const docSnap = await getDoc(doc(db, 'classes', classId))
  if (!docSnap.exists()) return null
  return { id: docSnap.id, ...docSnap.data() } as Class
}

/** Level from the leading number of the name ("10А" → 10), if it is 7–11. */
function levelFromName(name: string): Class['classLevel'] {
  const match = name.match(/^(\d+)/)
  const level = match ? parseInt(match[1], 10) : undefined
  return level && [7, 8, 9, 10, 11].includes(level) ? (level as Class['classLevel']) : undefined
}

export async function createClass(name: string, createdBy: string): Promise<string> {
  const classLevel = levelFromName(name)
  const docRef = await addDoc(collection(db, 'classes'), {
    name,
    ...(classLevel !== undefined && { classLevel }),
    academicYear: getCurrentAcademicYear(),
    studentIds: [],
    assignedTests: [],
    createdBy,
  })
  return docRef.id
}

export async function updateClass(id: string, data: Partial<Pick<Class, 'name' | 'activeBankId'>>): Promise<void> {
  await updateDoc(doc(db, 'classes', id), data)
}

/**
 * Makes one bank active for many classes at once (start of a quarter): one write per
 * class, in batches of up to 500 (Firestore limit).
 */
export async function setActiveBankForClasses(classIds: string[], bankId: string): Promise<void> {
  for (let i = 0; i < classIds.length; i += 500) {
    const batch = writeBatch(db)
    for (const id of classIds.slice(i, i + 500)) {
      batch.update(doc(db, 'classes', id), { activeBankId: bankId })
    }
    await batch.commit()
  }
}

/** Renames a class; the level follows the leading number of the new name, as on creation. */
export async function renameClass(id: string, name: string): Promise<void> {
  const classLevel = levelFromName(name)
  await updateDoc(doc(db, 'classes', id), {
    name,
    ...(classLevel !== undefined && { classLevel }),
  })
}

export async function deleteClass(id: string): Promise<void> {
  const classDoc = await getDoc(doc(db, 'classes', id))
  if (classDoc.exists()) {
    const studentIds: string[] = classDoc.data().studentIds ?? []
    if (studentIds.length > 0) {
      const batch = writeBatch(db)
      studentIds.forEach((uid) => {
        batch.update(doc(db, 'users', uid), { classId: '' })
      })
      await batch.commit()
    }
  }
  await deleteDoc(doc(db, 'classes', id))
}

export async function addStudentToClass(classId: string, studentId: string): Promise<void> {
  await updateDoc(doc(db, 'classes', classId), {
    studentIds: arrayUnion(studentId),
  })
  await updateDoc(doc(db, 'users', studentId), { classId })
}

export async function removeStudentFromClass(classId: string, studentId: string): Promise<void> {
  await updateDoc(doc(db, 'classes', classId), {
    studentIds: arrayRemove(studentId),
  })
  await updateDoc(doc(db, 'users', studentId), { classId: '' })
}

export async function assignTestToClass(classId: string, testId: string): Promise<void> {
  await updateDoc(doc(db, 'classes', classId), {
    assignedTests: arrayUnion(testId),
  })
}

/** Assigns one test to several classes in one batch (one write per class). */
export async function assignTestToClasses(classIds: string[], testId: string): Promise<void> {
  for (let i = 0; i < classIds.length; i += 500) {
    const batch = writeBatch(db)
    for (const id of classIds.slice(i, i + 500)) {
      batch.update(doc(db, 'classes', id), { assignedTests: arrayUnion(testId) })
    }
    await batch.commit()
  }
}

export async function removeTestFromClass(classId: string, testId: string): Promise<void> {
  await updateDoc(doc(db, 'classes', classId), {
    assignedTests: arrayRemove(testId),
  })
}

/** Tests visible to a student in their class (published, optionally filtered by activeBank). */
export async function getAssignedTests(classId: string): Promise<Test[]> {
  if (!classId) return []

  const classDoc = await getDoc(doc(db, 'classes', classId))
  if (!classDoc.exists()) return []
  const classData = classDoc.data() as Omit<Class, 'id'>

  const testIds: string[] = classData.assignedTests ?? []
  if (testIds.length === 0) return []

  // Одним заходом (по 30 id параллельно), а не N последовательных getDoc
  const results = (await getTestsByIds(testIds)).filter((t) => t.published)
  if (classData.activeBankId) {
    return results.filter((t) => t.testBankId === classData.activeBankId)
  }
  return results
}
