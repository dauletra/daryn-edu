import type { ClassLevel, Test } from '@/types'

/** Settings of the test form that a moderator usually repeats from test to test. */
export interface TestFormSettings {
  language: string
  timeLimit: number
  questionCount: number
  allowCalculator: boolean
  allowPeriodicTable: boolean
  allowSolubilityTable: boolean
  allowActivitySeries: boolean
}

/** What the form remembers between visits (localStorage, per user). */
export interface TestFormMemory {
  subjectId?: string
  classLevel?: ClassLevel
  /** Last settings used for each subject: chemistry gets its tables, math its calculator. */
  bySubject?: Record<string, TestFormSettings>
}

export const DEFAULT_TEST_SETTINGS: TestFormSettings = {
  language: 'ru',
  timeLimit: 30,
  questionCount: 20,
  allowCalculator: false,
  allowPeriodicTable: false,
  allowSolubilityTable: false,
  allowActivitySeries: false,
}

const CLASS_LEVELS: ClassLevel[] = [7, 8, 9, 10, 11]

/** Reads the remembered form state; anything malformed is dropped, never thrown. */
export function parseTestFormMemory(raw: string | null): TestFormMemory {
  if (!raw) return {}
  try {
    const v = JSON.parse(raw) as TestFormMemory
    if (!v || typeof v !== 'object') return {}
    return {
      subjectId: typeof v.subjectId === 'string' ? v.subjectId : undefined,
      classLevel: CLASS_LEVELS.includes(v.classLevel as ClassLevel) ? v.classLevel : undefined,
      bySubject: v.bySubject && typeof v.bySubject === 'object' ? v.bySubject : undefined,
    }
  } catch {
    return {}
  }
}

/**
 * Settings for a subject: what was used for it last time (remembered, or the moderator's
 * newest test of that subject), else the defaults.
 */
export function settingsForSubject(
  subjectId: string,
  memory: TestFormMemory,
  ownTests: Pick<Test, 'subjectId' | 'createdAt' | keyof TestFormSettings>[],
): TestFormSettings {
  const remembered = memory.bySubject?.[subjectId]
  if (remembered) return { ...DEFAULT_TEST_SETTINGS, ...remembered }
  const newest = ownTests
    .filter((t) => t.subjectId === subjectId)
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt))[0]
  if (!newest) return DEFAULT_TEST_SETTINGS
  return {
    language: newest.language || DEFAULT_TEST_SETTINGS.language,
    timeLimit: newest.timeLimit || DEFAULT_TEST_SETTINGS.timeLimit,
    questionCount: newest.questionCount || DEFAULT_TEST_SETTINGS.questionCount,
    allowCalculator: !!newest.allowCalculator,
    allowPeriodicTable: !!newest.allowPeriodicTable,
    allowSolubilityTable: !!newest.allowSolubilityTable,
    allowActivitySeries: !!newest.allowActivitySeries,
  }
}

/**
 * Variant numbers already taken in the bank for this subject, class level and language
 * (the test title is built from these, so a repeat gives two tests with one name),
 * and the first free number.
 */
export function variantNumbers(
  bankTests: Pick<Test, 'subjectId' | 'classLevel' | 'language' | 'variantNumber'>[],
  key: { subjectId: string; classLevel: ClassLevel; language: string },
): { taken: number[]; next: number } {
  const taken = [...new Set(
    bankTests
      .filter((t) => t.subjectId === key.subjectId && t.classLevel === key.classLevel && t.language === key.language)
      .map((t) => t.variantNumber || 1),
  )].sort((a, b) => a - b)
  let next = 1
  while (taken.includes(next)) next++
  return { taken, next }
}

function toMs(d: unknown): number {
  if (d instanceof Date) return d.getTime()
  if (d && typeof (d as { toMillis?: () => number }).toMillis === 'function') return (d as { toMillis: () => number }).toMillis()
  return 0
}
