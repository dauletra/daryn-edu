import type { TestResult, AppUser } from '@/types'
import { getResultTotal } from '@/utils/scoreUtils'

export interface SubjectMeta { subjectId: string; subjectName: string }

export interface StudentReportRow {
  student: AppUser
  bySubject: Map<string, TestResult>
  totalCorrect: number
  totalQuestions: number
  totalPct: number | null
}

export interface SubjectAverage {
  /** Средний балл (correctCount) среди сдавших */
  avgCorrect: number
  /** Средний процент среди сдавших */
  avgPct: number
}

export interface ClassReport {
  rows: StudentReportRow[]
  /** subjectId → максимальное число вопросов */
  subjectTotals: Map<string, number>
  /** subjectId → средние по классу (только предметы, где есть результаты) */
  subjectAverages: Map<string, SubjectAverage>
}

/** Общая сборка данных по классу — используется в Excel- и PDF-экспорте. */
export function buildClassReport(params: {
  classStudents: AppUser[]
  bankResults: TestResult[]
  classId: string
}): ClassReport {
  const { classStudents, bankResults, classId } = params
  const classResults = bankResults.filter((r) => r.classId === classId)

  const resultMap = new Map<string, Map<string, TestResult>>()
  for (const r of classResults) {
    if (!resultMap.has(r.studentId)) resultMap.set(r.studentId, new Map())
    resultMap.get(r.studentId)!.set(r.subjectId, r)
  }

  const subjectTotals = new Map<string, number>()
  for (const r of classResults) {
    subjectTotals.set(r.subjectId, Math.max(subjectTotals.get(r.subjectId) ?? 0, getResultTotal(r)))
  }

  const rows = classStudents.map((student) => {
    const bySubject = resultMap.get(student.uid) ?? new Map<string, TestResult>()
    let totalCorrect = 0
    let totalQuestions = 0
    for (const r of bySubject.values()) {
      totalCorrect += r.correctCount
      totalQuestions += getResultTotal(r)
    }
    const totalPct = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : null
    return { student, bySubject, totalCorrect, totalQuestions, totalPct }
  }).sort((a, b) => (b.totalPct ?? -1) - (a.totalPct ?? -1))

  // Средние считаются по ученикам текущего состава класса — как в таблице на странице
  const sums = new Map<string, { correct: number; pct: number; n: number }>()
  for (const { bySubject } of rows) {
    for (const r of bySubject.values()) {
      const s = sums.get(r.subjectId) ?? { correct: 0, pct: 0, n: 0 }
      s.correct += r.correctCount
      s.pct += r.score
      s.n += 1
      sums.set(r.subjectId, s)
    }
  }
  const subjectAverages = new Map<string, SubjectAverage>()
  for (const [subjectId, s] of sums) {
    subjectAverages.set(subjectId, { avgCorrect: s.correct / s.n, avgPct: Math.round(s.pct / s.n) })
  }

  return { rows, subjectTotals, subjectAverages }
}

/** Убирает символы, недопустимые в именах файлов. */
export function safeFileName(name: string): string {
  return name
    // Табы/переводы строк (попадают в ФИО при вставке из Excel) Windows не пропускает
    // при распаковке ZIP — файл молча теряется. Схлопываем любые пробельные в один пробел.
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim()
}
