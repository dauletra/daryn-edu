import type { Class, Test } from '@/types'
import { classesForBank } from './academicYear'

/**
 * State of one subject × parallel cell of a quarter:
 * - none: no test yet; draft: tests exist, none published;
 * - unassigned / partial / ready: published, assigned to none / some / all classes of the parallel;
 * - noClasses: published, but the parallel has no current classes.
 */
export type CellState = 'none' | 'draft' | 'unassigned' | 'partial' | 'ready' | 'noClasses'

export interface SubjectLevelCell {
  state: CellState
  /** Classes of the parallel that got at least one published test of this subject. */
  assignedClasses: number
  parallelClasses: number
}

export interface ClassRow {
  cls: Class
  /** The class's active bank is this one: its students see the bank's tests. */
  onBank: boolean
  /** Published tests of this bank assigned to the class. */
  bankTests: number
  /** Attempts the class should make: students × tests. */
  expectedAttempts: number
}

export interface QuarterSummary {
  levels: number[]
  subjects: { subjectId: string; subject: string }[]
  cell: (subjectId: string, level: number) => SubjectLevelCell
  classes: ClassRow[]
}

/** Everything the admin's start page shows about one bank (quarter), from tests and classes only. */
export function summarizeQuarter(
  bank: { id: string; academicYear: number },
  tests: Test[],
  allClasses: Class[]
): QuarterSummary {
  const bankTests = tests.filter((t) => t.testBankId === bank.id)
  const classes = classesForBank(allClasses, bank.academicYear)
  const published = new Set(bankTests.filter((t) => t.published).map((t) => t.id))

  const levels = [
    ...new Set([...classes.map((c) => c.classLevel), ...bankTests.map((t) => t.classLevel)]),
  ].filter((l): l is NonNullable<typeof l> => l !== undefined).sort((a, b) => a - b)

  const subjectNames = new Map<string, string>()
  for (const t of bankTests) subjectNames.set(t.subjectId, t.subject)
  const subjects = [...subjectNames]
    .map(([subjectId, subject]) => ({ subjectId, subject }))
    .sort((a, b) => a.subject.localeCompare(b.subject, 'kk'))

  const cell = (subjectId: string, level: number): SubjectLevelCell => {
    const own = bankTests.filter((t) => t.subjectId === subjectId && t.classLevel === level)
    const parallel = classes.filter((c) => c.classLevel === level)
    const ownPublished = own.filter((t) => published.has(t.id)).map((t) => t.id)
    const assignedClasses = parallel.filter((c) => ownPublished.some((id) => c.assignedTests?.includes(id))).length
    const base = { assignedClasses, parallelClasses: parallel.length }
    if (own.length === 0) return { state: 'none', ...base }
    if (ownPublished.length === 0) return { state: 'draft', ...base }
    if (parallel.length === 0) return { state: 'noClasses', ...base }
    if (assignedClasses === 0) return { state: 'unassigned', ...base }
    return { state: assignedClasses < parallel.length ? 'partial' : 'ready', ...base }
  }

  const rows = classes.map((cls) => {
    const count = (cls.assignedTests ?? []).filter((id) => published.has(id)).length
    return {
      cls,
      onBank: cls.activeBankId === bank.id,
      bankTests: count,
      expectedAttempts: count * (cls.studentIds?.length ?? 0),
    }
  })

  return { levels, subjects, cell, classes: rows }
}
