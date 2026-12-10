// Admin start page: what is ready in a quarter, per subject × parallel and per class.
import { describe, expect, test } from 'vitest'
import { summarizeQuarter } from '@/utils/quarterSummary'
import type { Class, ClassLevel, Test } from '@/types'

const bank = { id: 'b2', academicYear: 2026 }

const t = (id: string, subjectId: string, classLevel: ClassLevel, published: boolean, testBankId = 'b2'): Test => ({
  id, subjectId, subject: subjectId === 'math' ? 'Математика' : 'Химия', classLevel, published, testBankId,
  title: id, language: 'kz', variantNumber: 1, createdBy: 'm1', timeLimit: 40, questionCount: 10, createdAt: new Date(0),
})

const c = (id: string, classLevel: ClassLevel, assignedTests: string[], students: number, extra: Partial<Class> = {}): Class => ({
  id, name: id, classLevel, assignedTests, academicYear: 2026, activeBankId: 'b2',
  studentIds: Array.from({ length: students }, (_, i) => `${id}-s${i}`), ...extra,
})

describe('quarter summary', () => {
  const tests = [
    t('math9', 'math', 9, true),
    t('math10', 'math', 10, true),
    t('chem9', 'chem', 9, false),
    t('chem11', 'chem', 11, true),
    t('old', 'math', 9, true, 'b1'), // another bank: ignored
  ]
  const classes = [
    c('9А', 9, ['math9', 'old'], 10),
    c('9Ә', 9, [], 8, { activeBankId: 'b1' }),
    c('10А', 10, ['math10'], 5),
    c('8А-old', 8, ['math9'], 3, { academicYear: 2025, archived: true }), // past year: ignored
  ]
  const s = summarizeQuarter(bank, tests, classes)

  test('columns are the parallels with classes or tests, rows the subjects with tests', () => {
    expect(s.levels).toEqual([9, 10, 11])
    expect(s.subjects.map((x) => x.subjectId)).toEqual(['math', 'chem'])
  })

  test('cell states', () => {
    expect(s.cell('math', 9)).toEqual({ state: 'partial', assignedClasses: 1, parallelClasses: 2 })
    expect(s.cell('math', 10).state).toBe('ready')
    expect(s.cell('chem', 9).state).toBe('draft')
    expect(s.cell('chem', 10).state).toBe('none')
    expect(s.cell('chem', 11).state).toBe('noClasses')
    expect(summarizeQuarter(bank, [t('m9', 'math', 9, true)], classes).cell('math', 9).state).toBe('unassigned')
  })

  test('class rows: active bank and expected attempts count only this bank', () => {
    expect(s.classes.map((r) => [r.cls.id, r.onBank, r.bankTests, r.expectedAttempts])).toEqual([
      ['9А', true, 1, 10],
      ['9Ә', false, 0, 0],
      ['10А', true, 1, 5],
    ])
  })
})
