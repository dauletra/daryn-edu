// Small shared helpers: grades, titles, passwords, academic year, input checks.
import { describe, expect, test } from 'vitest'
import { getGrade, getResultTotal, getScoreVariant } from '@/utils/scoreUtils'
import { generateTestTitle, isBankOpen, studentTestTitle } from '@/utils/testTitle'
import { generateEmailFromName, generatePassword } from '@/utils/transliterate'
import { classesForBank, getCurrentAcademicYear, promotedClassName } from '@/utils/academicYear'
import { testAssignmentChoices } from '@/utils/testAssignment'
import type { Class } from '@/types'
import { parsePositiveInt } from '@/utils/validation'
import { pseudonymizeStudents } from '../../functions/src/ai/generateReport'
import { docId, str } from '../../functions/src/validation'

describe('grades', () => {
  test.each([
    [100, 5], [85, 5], [84, 4], [65, 4], [64, 3], [40, 3], [39, 2], [0, 2],
  ])('%i%% → %i', (score, grade) => {
    expect(getGrade(score)).toBe(grade)
  })

  test('badge variant follows the grade', () => {
    const variant = { 5: 'success', 4: 'info', 3: 'warning', 2: 'danger' } as const
    for (let s = 0; s <= 100; s++) {
      expect(getScoreVariant(s)).toBe(variant[getGrade(s) as 2 | 3 | 4 | 5])
    }
  })

  test('total: stored, or every question for old results', () => {
    expect(getResultTotal({ total: 7, questionIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] })).toBe(7)
    expect(getResultTotal({ questionIds: ['a', 'b'] })).toBe(2)
  })
})

describe('titles', () => {
  test('students don\'t see the variant number', () => {
    const title = generateTestTitle({ subject: 'Химия', classLevel: 9, variantNumber: 3 })
    expect(title).toBe('Химия - 9 сын. - Нұсқа 3')
    expect(studentTestTitle(title)).toBe('Химия - 9 сын.')
    expect(studentTestTitle('Физика - 8 сын. - Вариант 12')).toBe('Физика - 8 сын.')
  })

  test('banks without locked are open', () => {
    expect(isBankOpen({})).toBe(true)
    expect(isBankOpen({ locked: true })).toBe(false)
    expect(isBankOpen(null)).toBe(false)
  })
})

describe('accounts', () => {
  test('passwords: length, no ambiguous characters, not repeated', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const p = generatePassword()
      expect(p).toMatch(/^[abcdefghijkmnpqrstuvwxyz23456789]{8}$/)
      seen.add(p)
    }
    expect(seen.size).toBe(200)
  })

  test('email is built from a transliterated name', () => {
    expect(generateEmailFromName('Әлиев', 'Асқар', 2)).toMatch(/^[a-z0-9._-]+@[a-z0-9.-]+$/)
  })
})

describe('academic year', () => {
  test('starts in August', () => {
    expect(getCurrentAcademicYear(new Date(2026, 6, 31))).toBe(2025)
    expect(getCurrentAcademicYear(new Date(2026, 7, 1))).toBe(2026)
  })

  test('a bank can be made active for current classes of its year only', () => {
    const cls = (id: string, extra: Partial<Class> = {}): Class =>
      ({ id, name: id, studentIds: [], assignedTests: [], ...extra })
    const classes = [
      cls('10А', { classLevel: 10, academicYear: 2026 }),
      cls('9Ә', { classLevel: 9, academicYear: 2026 }),
      cls('9А', { classLevel: 9, academicYear: 2026 }),
      cls('old', { classLevel: 9, academicYear: 2025, archived: true }),
      cls('same-year-archived', { classLevel: 9, academicYear: 2026, archived: true }),
      cls('next', { classLevel: 8, academicYear: 2027 }),
      cls('legacy'), // no academicYear: predates the first transition, matches any year
    ]
    expect(classesForBank(classes, 2026).map((c) => c.id)).toEqual(['9А', '9Ә', '10А', 'legacy'])
    expect(classesForBank(classes, 2025).map((c) => c.id)).toEqual(['legacy'])
  })

  test('a test is offered to its whole parallel, minus classes that already have it', () => {
    const cls = (id: string, classLevel: Class['classLevel'], assignedTests: string[] = []): Class =>
      ({ id, name: id, classLevel, studentIds: [], assignedTests, academicYear: 2026 })
    const classes = [
      cls('10Ә', 10, ['t1']),
      cls('10А', 10),
      cls('9А', 9),
      { ...cls('10Б-old', 10), academicYear: 2025, archived: true },
    ]
    const choices = testAssignmentChoices(classes, { id: 't1', classLevel: 10 }, 2026)
    expect(choices.classes.map((c) => c.id)).toEqual(['9А', '10А', '10Ә'])
    expect([...choices.assigned]).toEqual(['10Ә'])
    expect([...choices.preselected]).toEqual(['10А'])
    // A test without a level preselects nothing
    expect(testAssignmentChoices(classes, { id: 't2' }, 2026).preselected.size).toBe(0)
  })

  test('promoted class name', () => {
    expect(promotedClassName('10А', 11)).toBe('11А')
    expect(promotedClassName('Дарын', 8)).toBe('Дарын')
  })

  test('positive integers only', () => {
    expect(parsePositiveInt('')).toBeNull()
    expect(parsePositiveInt('0')).toBeNull()
    expect(parsePositiveInt('12')).toBe(12)
  })
})

describe('functions input checks', () => {
  test('document ids can\'t point at another path', () => {
    expect(docId('tMath9', 'testId')).toBe('tMath9')
    expect(() => docId('tMath9/questions/q1', 'testId')).toThrow()
    expect(() => docId('', 'testId')).toThrow()
    expect(() => docId(42, 'testId')).toThrow()
    expect(() => docId('x'.repeat(129), 'testId')).toThrow()
  })

  test('strings are trimmed and bounded', () => {
    expect(str('  Тақырып  ', 'topic', { max: 10 })).toBe('Тақырып')
    expect(() => str('   ', 'topic', { max: 10 })).toThrow()
    expect(() => str('x'.repeat(11), 'topic', { max: 10 })).toThrow()
    expect(str(undefined, 'level', { max: 10, optional: true })).toBe('')
  })
})

describe('AI report pseudonyms', () => {
  test('names never reach the prompt and come back in the text', () => {
    const stat = (name: string) => ({ name, className: '9А', avgScore: 30, attempts: 1, subjects: [] })
    const { students, restore } = pseudonymizeStudents([stat('Әлиев Асқар'), stat('Серікова Дана')])
    expect(JSON.stringify(students)).not.toMatch(/Әлиев|Серікова/)
    expect(restore('[S1] (32%) және S2. CSS1, [S9]')).toBe('Әлиев Асқар (32%) және Серікова Дана. CSS1, [S9]')
  })
})
