// Admin reports: bank / parallel report and the bank comparison.
import { describe, expect, test } from 'vitest'
import type { Class, StudentUser, TestBank, TestResult } from '@/types'
import { computeBankReport, computeParallelReport } from '@/pages/Admin/parallelReport/reportComputations'
import { computeCompareReport } from '@/pages/Admin/parallelReport/compareComputations'

const cls = (id: string, name: string, classLevel: number, studentIds: string[], extra: Partial<Class> = {}) =>
  ({ id, name, classLevel, studentIds, assignedTests: [], ...extra }) as unknown as Class

const student = (uid: string, name = uid) => ({ uid, name, role: 'student' }) as unknown as StudentUser

let seq = 0
const result = (studentId: string, classId: string, classLevel: number, subject: string, score: number, at = ++seq) =>
  ({
    id: `${studentId}_${subject}_${at}`,
    studentId,
    classId,
    classLevel,
    subject,
    score,
    submittedAt: { toMillis: () => at },
  }) as unknown as TestResult

const classes = [
  cls('c9a', '9А', 9, ['s1', 's2', 's3']),
  cls('c9b', '9Ә', 9, ['s4']),
  cls('c10a', '10А', 10, ['s5']),
  // Last year's class (archived): its students must not count this year
  cls('old9', '9А', 9, ['s9'], { academicYear: 2025, archived: true }),
]
const students = ['s1', 's2', 's3', 's4', 's5', 's9', 'gone'].map((u) => student(u))

const results = [
  result('s1', 'c9a', 9, 'Математика', 90),
  result('s2', 'c9a', 9, 'Математика', 30),
  result('s1', 'c9a', 9, 'Химия', 70),
  result('s4', 'c9b', 9, 'Математика', 60),
  result('s5', 'c10a', 10, 'Математика', 50),
  // A student transferred out (not on any roster): excluded
  result('gone', 'c9a', 9, 'Математика', 0),
]

describe('computeBankReport', () => {
  const report = computeBankReport({
    bankTitle: 'Бақылау',
    period: '1-тоқсан',
    academicYear: 2026,
    results,
    classes: classes.map((c) => (c.id === 'old9' ? c : ({ ...c, academicYear: 2026 }) as Class)),
    students,
  })

  test('counts only students on this year\'s rosters', () => {
    expect(report.overall.studentsTotal).toBe(5) // s1–s5, not s9 or "gone"
    expect(report.overall.studentsTook).toBe(4)
    expect(report.overall.studentsTook).toBeLessThanOrEqual(report.overall.studentsTotal)
  })

  test('averages, pass rate and grades', () => {
    // 90, 30, 70, 60, 50 → avg 60; passed (≥40) 4 of 5
    expect(report.overall.avgScore).toBe(60)
    expect(report.overall.passRate).toBe(80)
    expect(report.overall.gradeDistribution).toEqual({ grade5: 1, grade4: 1, grade3: 2, grade2: 1 })
  })

  test('by parallel and by class', () => {
    expect(report.byParallel.map((p) => [p.classLevel, p.studentsTook])).toEqual([
      [9, 3],
      [10, 1],
    ])
    const c9a = report.byClass.find((c) => c.className === '9А')!
    expect(c9a).toMatchObject({ studentsTotal: 3, studentsTook: 2 })
  })

  test('students: weakest first, average over subjects', () => {
    expect(report.byStudent[0].name).toBe('s2')
    const s1 = report.byStudent.find((s) => s.name === 's1')!
    expect(s1).toMatchObject({ avgScore: 80, attempts: 2 })
  })

  test('a retaken subject counts the latest attempt', () => {
    const r = computeBankReport({
      bankTitle: 'B',
      period: 'P',
      academicYear: 2026,
      results: [result('s1', 'c9a', 9, 'Физика', 20, 1), result('s1', 'c9a', 9, 'Физика', 95, 2)],
      classes,
      students,
    })
    expect(r.byStudent[0].subjects).toEqual([{ subject: 'Физика', score: 95 }])
  })
})

describe('computeParallelReport', () => {
  test('only the requested parallel', () => {
    const r = computeParallelReport({
      bankTitle: 'B',
      period: 'P',
      classLevel: 10,
      academicYear: 2026,
      results,
      classes,
      students,
    })
    expect(r.overall.studentsTotal).toBe(1)
    expect(r.byClass.map((c) => c.className)).toEqual(['10А'])
  })
})

describe('computeCompareReport', () => {
  const bank = (id: string, academicYear: number, quarter: number) =>
    ({ id, name: id, academicYear, quarter }) as unknown as TestBank

  test('banks in chronological order with their own coverage', () => {
    const r = computeCompareReport({
      banks: [bank('q2', 2026, 2), bank('q1', 2026, 1), bank('prev', 2025, 4)],
      resultsByBankId: {
        q1: [result('s1', 'c9a', 9, 'Математика', 40)],
        q2: [result('s1', 'c9a', 9, 'Математика', 80), result('s5', 'c10a', 10, 'Химия', 60)],
      },
      classes: classes.map((c) => (c.id === 'old9' ? c : ({ ...c, academicYear: 2026 }) as Class)),
      students,
    })
    expect(r.banks.map((b) => b.id)).toEqual(['prev', 'q1', 'q2'])
    expect(r.banks[0].overall).toMatchObject({ studentsTotal: 1, studentsTook: 0, avgScore: 0 })
    expect(r.banks[2].overall).toMatchObject({ studentsTotal: 5, studentsTook: 2, avgScore: 70 })
    expect(r.parallels).toEqual([9, 10])
    expect(r.subjects).toEqual(['Математика', 'Химия'])
  })
})
