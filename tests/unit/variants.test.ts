import { describe, expect, it } from 'vitest'
import {
  autoDistribute,
  classNamesUsing,
  classVariant,
  variantChanges,
  variantGroups,
} from '../../src/utils/variants'
import { testAssignmentChoices } from '../../src/utils/testAssignment'
import type { Class } from '../../src/types'
import { pickOtherVariantAttempt } from '../../functions/src/tests/variantRule'

const t = (id: string, subject: string, variantNumber: number, over: Record<string, unknown> = {}) => ({
  id, testBankId: 'b1', subjectId: subject, subject, classLevel: 9 as const, language: 'kz', variantNumber, published: true, ...over,
})

describe('variantGroups', () => {
  it('groups by subject, level and language, variants by number', () => {
    const groups = variantGroups([
      t('p2', 'Физика', 2), t('p1', 'Физика', 1), t('pr', 'Физика', 1, { language: 'ru' }),
      t('c1', 'Химия', 1), t('p10', 'Физика', 1, { classLevel: 10 }),
    ])
    expect(groups.map((g) => [g.subject, g.classLevel, g.language, g.variants.map((v) => v.id)])).toEqual([
      ['Физика', 9, 'kz', ['p1', 'p2']],
      ['Физика', 9, 'ru', ['pr']],
      ['Физика', 10, 'kz', ['p10']],
      ['Химия', 9, 'kz', ['c1']],
    ])
  })
})

describe('distribution', () => {
  const group = { variants: [t('v1', 'Физика', 1), t('v2', 'Физика', 2), t('v3', 'Физика', 3, { published: false })] }
  const classes = [
    { id: 'a', name: '9А', assignedTests: ['v1', 'x'] },
    { id: 'b', name: '9Ә', assignedTests: ['v1', 'v2'] },
    { id: 'c', name: '9Б', assignedTests: [] },
  ]

  it('names the classes of a variant and finds the variant of a class', () => {
    expect(classNamesUsing('v1', classes)).toBe('9А, 9Ә')
    expect(classVariant(classes[0], group)).toBe('v1')
    expect(classVariant(classes[2], group)).toBeNull()
  })

  it('hands published variants out in turn', () => {
    expect([...autoDistribute(['a', 'b', 'c'], group.variants)]).toEqual([['a', 'v1'], ['b', 'v2'], ['c', 'v1']])
    expect(autoDistribute(['a'], [{ id: 'd', published: false }]).size).toBe(0)
  })

  it('writes only what changes and drops extra variants', () => {
    const wanted = new Map<string, string | null>([['a', 'v1'], ['b', 'v2'], ['c', 'v2']])
    expect(variantChanges(classes, group, wanted)).toEqual([
      { classId: 'b', addId: null, removeIds: ['v1'] },
      { classId: 'c', addId: 'v2', removeIds: [] },
    ])
    expect(variantChanges(classes, group, new Map([['a', null]]))).toEqual([{ classId: 'a', addId: null, removeIds: ['v1'] }])
  })
})

describe('testAssignmentChoices with variants', () => {
  it('does not tick classes that already have another variant', () => {
    const cls = (id: string, assignedTests: string[]) =>
      ({ id, name: id, classLevel: 9, academicYear: 2026, studentIds: [], assignedTests }) as Class
    const choices = testAssignmentChoices([cls('9А', ['v1']), cls('9Ә', ['v2']), cls('9Б', [])], { id: 'v2', classLevel: 9 }, 2026, ['v1'])
    expect([...choices.assigned]).toEqual(['9Ә'])
    expect([...choices.preselected]).toEqual(['9Б'])
    expect([...choices.otherVariant]).toEqual([['9А', 'v1']])
  })
})

describe('pickOtherVariantAttempt (server)', () => {
  const test = { id: 'v2', testBankId: 'b1', subjectId: 'math', classLevel: 9 }

  it('finds an attempt at another variant of the same subject and level, finished first', () => {
    const attempts = [
      { testId: 'v2', subjectId: 'math', classLevel: 9, status: 'completed' }, // this test itself
      { testId: 'c1', subjectId: 'chem', classLevel: 9, status: 'completed' }, // other subject
      { testId: 'm10', subjectId: 'math', classLevel: 10, status: 'completed' }, // other level
      { testId: 'v3', subjectId: 'math', classLevel: 9, status: 'in_progress' },
      { testId: 'v1', subjectId: 'math', classLevel: 9, status: 'completed' },
    ]
    expect(pickOtherVariantAttempt(attempts, test)?.testId).toBe('v1')
    expect(pickOtherVariantAttempt(attempts.slice(0, 4), test)?.testId).toBe('v3')
    expect(pickOtherVariantAttempt(attempts.slice(0, 3), test)).toBeNull()
  })
})
