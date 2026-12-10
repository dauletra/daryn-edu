// Small shared helpers: grades, titles, passwords, academic year, input checks.
import { describe, expect, test } from 'vitest'
import { getGrade, getResultTotal, getScoreVariant } from '@/utils/scoreUtils'
import { generateTestTitle, isBankOpen, studentTestTitle } from '@/utils/testTitle'
import { generateEmailFromName, generatePassword } from '@/utils/transliterate'
import { getCurrentAcademicYear, promotedClassName } from '@/utils/academicYear'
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
