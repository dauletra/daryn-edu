import type { Class } from '@/types'

/**
 * Start year of the current academic year (Sep–May). From August on it is the
 * new year, so classes created during preparation belong to the coming year.
 */
export function getCurrentAcademicYear(date: Date = new Date()): number {
  return date.getMonth() >= 7 ? date.getFullYear() : date.getFullYear() - 1
}

export function formatAcademicYear(year: number): string {
  return `${year}–${year + 1}`
}

export function isActiveClass(cls: Class): boolean {
  return !cls.archived
}

/**
 * Classes that existed in the given academic year (e.g. the year of a test bank).
 * Classes without academicYear predate the first transition and match any year.
 */
export function classesOfYear(classes: Class[], year: number | undefined): Class[] {
  if (year === undefined) return classes
  return classes.filter((c) => c.academicYear === undefined || c.academicYear === year)
}

/**
 * Current (not archived) classes that can take a bank as their active one: those of the
 * bank's academic year, sorted by level and name. Archived classes are history and stay
 * as they were.
 */
export function classesForBank(classes: Class[], bankAcademicYear: number): Class[] {
  return classesOfYear(classes.filter(isActiveClass), bankAcademicYear).sort(
    (a, b) => (a.classLevel ?? 99) - (b.classLevel ?? 99) || a.name.localeCompare(b.name)
  )
}

/**
 * Students enrolled in the given classes, by the class rosters (studentIds).
 * Archived classes keep their year-end roster, so this stays correct for past years,
 * unlike users.classId which always points to the current class.
 */
export function studentsOfClasses<T extends { uid: string }>(classes: Class[], students: T[]): T[] {
  const ids = new Set(classes.flatMap((c) => c.studentIds ?? []))
  return students.filter((s) => ids.has(s.uid))
}

/** Next-year name: the first number in the name becomes the new level ("10А" → "11А"). */
export function promotedClassName(name: string, newLevel: number): string {
  return /\d+/.test(name) ? name.replace(/\d+/, String(newLevel)) : name
}
