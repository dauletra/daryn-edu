import type { Class, Question, TestResult } from '@/types'

export interface PendingStudent {
  studentId: string
  classId: string
  /** Started but not finished yet (or abandoned: the night job closes it). */
  inProgress: boolean
}

/**
 * Students who should take the test but have no finished attempt: everyone in the current
 * classes the test is assigned to, minus finished attempts and students marked absent.
 * Sorted by class, then started ones first.
 */
export function pendingStudents(
  classes: Pick<Class, 'id' | 'name' | 'studentIds' | 'archived' | 'assignedTests'>[],
  testId: string,
  results: Pick<TestResult, 'studentId' | 'status'>[],
  absentStudentIds: string[],
): PendingStudent[] {
  const finished = new Set(results.filter((r) => r.status === 'completed').map((r) => r.studentId))
  const started = new Set(results.filter((r) => r.status === 'in_progress').map((r) => r.studentId))
  const absent = new Set(absentStudentIds)
  const seen = new Set<string>()
  const out: PendingStudent[] = []
  const testClasses = classes
    .filter((c) => !c.archived && c.assignedTests?.includes(testId))
    .sort((a, b) => a.name.localeCompare(b.name, 'kk'))
  for (const cls of testClasses) {
    const rows = (cls.studentIds ?? [])
      .filter((id) => !finished.has(id) && !absent.has(id) && !seen.has(id))
      .map((id) => ({ studentId: id, classId: cls.id, inProgress: started.has(id) }))
      .sort((a, b) => Number(b.inProgress) - Number(a.inProgress))
    rows.forEach((r) => seen.add(r.studentId))
    out.push(...rows)
  }
  return out
}

export interface QuestionStat {
  question: Pick<Question, 'id' | 'text' | 'options' | 'correctIndex'>
  /** Finished attempts that got this question (voided answers left out). */
  attempts: number
  correct: number
  /** No option chosen. */
  unanswered: number
  /** How many picked each option, by the question's own option order. */
  picks: number[]
  /** Share of correct answers, 0–100. */
  pct: number
}

/**
 * Per-question picture of a test from finished attempts: how many got it right and which
 * options were picked. Picks are mapped back from the student's shuffled order.
 * Hardest questions first.
 */
export function questionStats(
  results: Pick<TestResult, 'status' | 'questionIds' | 'answers' | 'optionsMap'>[],
  questions: Pick<Question, 'id' | 'text' | 'options' | 'correctIndex' | 'voided'>[],
): QuestionStat[] {
  const stats = new Map<string, QuestionStat>()
  for (const q of questions) {
    if (q.voided) continue
    stats.set(q.id, { question: q, attempts: 0, correct: 0, unanswered: 0, picks: q.options.map(() => 0), pct: 0 })
  }
  for (const r of results) {
    if (r.status !== 'completed') continue
    for (const qId of r.questionIds) {
      const s = stats.get(qId)
      if (!s) continue
      const answer = r.answers.find((a) => a.questionId === qId)
      if (answer?.voided) continue
      s.attempts++
      if (answer?.correct) s.correct++
      const shown = answer?.selectedIndex ?? -1
      if (shown < 0) {
        s.unanswered++
        continue
      }
      const map = r.optionsMap?.[qId]
      const original = map ? map[shown] : shown
      if (original !== undefined && original >= 0 && original < s.picks.length) s.picks[original]++
    }
  }
  return [...stats.values()]
    .filter((s) => s.attempts > 0)
    .map((s) => ({ ...s, pct: Math.round((s.correct / s.attempts) * 100) }))
    .sort((a, b) => a.pct - b.pct || b.attempts - a.attempts)
}
