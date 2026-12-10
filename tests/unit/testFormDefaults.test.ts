import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TEST_SETTINGS,
  parseTestFormMemory,
  settingsForSubject,
  variantNumbers,
} from '../../src/utils/testFormDefaults'

describe('variantNumbers', () => {
  const tests = [
    { subjectId: 'math', classLevel: 9 as const, language: 'kz', variantNumber: 1 },
    { subjectId: 'math', classLevel: 9 as const, language: 'kz', variantNumber: 3 },
    { subjectId: 'math', classLevel: 9 as const, language: 'ru', variantNumber: 1 },
    { subjectId: 'math', classLevel: 10 as const, language: 'kz', variantNumber: 1 },
    { subjectId: 'chem', classLevel: 9 as const, language: 'kz', variantNumber: 2 },
  ]

  it('lists taken numbers for the same subject, level and language and gives the first gap', () => {
    expect(variantNumbers(tests, { subjectId: 'math', classLevel: 9, language: 'kz' })).toEqual({ taken: [1, 3], next: 2 })
    expect(variantNumbers(tests, { subjectId: 'chem', classLevel: 9, language: 'kz' })).toEqual({ taken: [2], next: 1 })
    expect(variantNumbers(tests, { subjectId: 'bio', classLevel: 9, language: 'kz' })).toEqual({ taken: [], next: 1 })
  })
})

describe('settingsForSubject', () => {
  const chem = { ...DEFAULT_TEST_SETTINGS, timeLimit: 45, allowPeriodicTable: true }

  it('prefers what was remembered for the subject', () => {
    expect(settingsForSubject('chem', { bySubject: { chem } }, [])).toEqual(chem)
  })

  it('falls back to the newest own test of the subject, then to the defaults', () => {
    const own = [
      { subjectId: 'math', createdAt: new Date('2026-09-01'), ...DEFAULT_TEST_SETTINGS, timeLimit: 40 },
      { subjectId: 'math', createdAt: new Date('2026-10-01'), ...DEFAULT_TEST_SETTINGS, timeLimit: 50, allowCalculator: true },
    ]
    expect(settingsForSubject('math', {}, own)).toMatchObject({ timeLimit: 50, allowCalculator: true })
    expect(settingsForSubject('bio', {}, own)).toEqual(DEFAULT_TEST_SETTINGS)
  })
})

describe('parseTestFormMemory', () => {
  it('drops malformed values instead of throwing', () => {
    expect(parseTestFormMemory(null)).toEqual({})
    expect(parseTestFormMemory('{oops')).toEqual({})
    expect(parseTestFormMemory('{"subjectId":"math","classLevel":12}')).toEqual({ subjectId: 'math', classLevel: undefined, bySubject: undefined })
    expect(parseTestFormMemory('{"classLevel":9}').classLevel).toBe(9)
  })
})
