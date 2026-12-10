import type { Class } from '@/types'
import { classesForBank } from './academicYear'

export interface AssignmentChoices {
  /** Current classes of the bank's academic year, by level and name. */
  classes: Class[]
  /** Classes that already have the test. */
  assigned: Set<string>
  /** Default selection: classes of the test's parallel that don't have it yet. */
  preselected: Set<string>
}

/**
 * Which classes a test can be assigned to, and which to tick by default. A teacher thinks
 * "this is the 10th-grade test", so the whole 10th parallel is offered at once.
 */
export function testAssignmentChoices(
  classes: Class[],
  test: { id: string; classLevel?: number },
  bankAcademicYear: number
): AssignmentChoices {
  const list = classesForBank(classes, bankAcademicYear)
  const assigned = new Set(list.filter((c) => c.assignedTests?.includes(test.id)).map((c) => c.id))
  const preselected = new Set(
    list
      .filter((c) => test.classLevel !== undefined && c.classLevel === test.classLevel && !assigned.has(c.id))
      .map((c) => c.id)
  )
  return { classes: list, assigned, preselected }
}
