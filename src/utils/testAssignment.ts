import type { Class } from '@/types'
import { classesForBank } from './academicYear'

export interface AssignmentChoices {
  /** Current classes of the bank's academic year, by level and name. */
  classes: Class[]
  /** Classes that already have the test. */
  assigned: Set<string>
  /** Default selection: classes of the test's parallel that have no variant of it yet. */
  preselected: Set<string>
  /** Classes that have another variant of this test: classId → that variant's id. */
  otherVariant: Map<string, string>
}

/**
 * Which classes a test can be assigned to, and which to tick by default. A teacher thinks
 * "this is the 10th-grade test", so the whole 10th parallel is offered at once.
 */
export function testAssignmentChoices(
  classes: Class[],
  test: { id: string; classLevel?: number },
  bankAcademicYear: number,
  /** Other variants of the test (same bank, subject, level, language). */
  otherVariantIds: string[] = []
): AssignmentChoices {
  const list = classesForBank(classes, bankAcademicYear)
  const assigned = new Set(list.filter((c) => c.assignedTests?.includes(test.id)).map((c) => c.id))
  const otherVariant = new Map<string, string>()
  for (const c of list) {
    const other = otherVariantIds.find((id) => c.assignedTests?.includes(id))
    if (other && !assigned.has(c.id)) otherVariant.set(c.id, other)
  }
  // A class with another variant keeps it unless the teacher ticks it on purpose
  const preselected = new Set(
    list
      .filter((c) => test.classLevel !== undefined && c.classLevel === test.classLevel)
      .filter((c) => !assigned.has(c.id) && !otherVariant.has(c.id))
      .map((c) => c.id)
  )
  return { classes: list, assigned, preselected, otherVariant }
}
