// Server-side grading and timing (functions/src/tests). Pure functions only:
// nothing here talks to Firestore.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import {
  getStoredScore,
  scoreAnswers,
  shuffleOptions,
  type QuestionKey,
} from '../../functions/src/tests/grading'
import {
  computeDeadlineMs,
  DEFAULT_TIME_LIMIT_MIN,
  getDeadlineMs,
  GRACE_PERIOD_MS,
} from '../../functions/src/tests/timing'

const keys = (entries: Record<string, number | 'voided'>) =>
  new Map<string, QuestionKey>(
    Object.entries(entries).map(([id, k]) => [
      id,
      k === 'voided' ? { correctIndex: 0, voided: true } : { correctIndex: k, voided: false },
    ])
  )

describe('scoreAnswers', () => {
  test('maps the shuffled choice back to the original option', () => {
    // Student saw options in order [2, 0, 1]: shuffled index 0 is original 2
    const r = scoreAnswers(['q1'], [{ questionId: 'q1', selectedIndex: 0 }], { q1: [2, 0, 1] }, keys({ q1: 2 }))
    expect(r.correctCount).toBe(1)
    expect(r.score).toBe(100)
  })

  test('without optionsMap the index is compared as is', () => {
    const r = scoreAnswers(['q1'], [{ questionId: 'q1', selectedIndex: 1 }], undefined, keys({ q1: 1 }))
    expect(r.correctCount).toBe(1)
  })

  test('unanswered and out-of-range choices are wrong', () => {
    const r = scoreAnswers(
      ['q1', 'q2', 'q3'],
      [
        { questionId: 'q2', selectedIndex: -1 },
        { questionId: 'q3', selectedIndex: 9 },
      ],
      { q3: [0, 1, 2] },
      keys({ q1: 0, q2: 0, q3: 0 })
    )
    expect(r.correctCount).toBe(0)
    expect(r.wrongQuestionIds).toEqual(['q1', 'q2', 'q3'])
    expect(r.gradedAnswers.find((a) => a.questionId === 'q1')?.selectedIndex).toBe(-1)
  })

  test('voided and deleted questions are left out of the total', () => {
    const r = scoreAnswers(
      ['q1', 'q2', 'q3', 'qGone'],
      [
        { questionId: 'q1', selectedIndex: 0 },
        { questionId: 'q2', selectedIndex: 0 },
      ],
      undefined,
      keys({ q1: 0, q2: 'voided', q3: 1 })
    )
    expect(r.total).toBe(2) // q1, q3
    expect(r.correctCount).toBe(1)
    expect(r.score).toBe(50)
    expect(r.wrongQuestionIds).toEqual(['q3'])
    expect(r.gradedAnswers.filter((a) => a.voided).map((a) => a.questionId)).toEqual(['q2', 'qGone'])
  })

  test('score is rounded to a whole percent', () => {
    const r = scoreAnswers(
      ['a', 'b', 'c'],
      [
        { questionId: 'a', selectedIndex: 0 },
        { questionId: 'b', selectedIndex: 0 },
      ],
      undefined,
      keys({ a: 0, b: 0, c: 0 })
    )
    expect(r.score).toBe(67)
  })

  test('all questions voided gives 0 out of 0, not NaN', () => {
    const r = scoreAnswers(['q1'], [], undefined, keys({ q1: 'voided' }))
    expect(r).toMatchObject({ total: 0, correctCount: 0, score: 0 })
  })
})

describe('getStoredScore', () => {
  test('old results without total are graded out of all questions', () => {
    expect(getStoredScore({ score: 80, correctCount: 8, questionIds: new Array(10).fill('q') })).toEqual({
      score: 80,
      correctCount: 8,
      total: 10,
    })
  })

  test('total excludes voided questions when stored', () => {
    expect(getStoredScore({ score: 100, correctCount: 7, total: 7, questionIds: new Array(8).fill('q') }).total).toBe(7)
  })
})

describe('shuffleOptions', () => {
  test('map points every shuffled position at its original option', () => {
    const options = ['A', 'B', 'C', 'D', 'E']
    for (let run = 0; run < 50; run++) {
      const { shuffled, map } = shuffleOptions(options)
      expect([...map].sort()).toEqual([0, 1, 2, 3, 4])
      shuffled.forEach((opt, i) => expect(opt).toBe(options[map[i]]))
    }
  })
})

describe('deadline', () => {
  const ts = (ms: number) => ({ toMillis: () => ms })

  test('time limit in minutes; legacy tests without one get the default', () => {
    expect(computeDeadlineMs(1_000, 30)).toBe(1_000 + 30 * 60_000)
    expect(computeDeadlineMs(1_000, undefined)).toBe(1_000 + DEFAULT_TIME_LIMIT_MIN * 60_000)
    expect(computeDeadlineMs(1_000, 0)).toBe(1_000 + DEFAULT_TIME_LIMIT_MIN * 60_000)
  })

  test('a stored deadline wins over the current time limit of the test', () => {
    expect(getDeadlineMs({ deadlineAt: ts(5_000), startedAt: ts(0) }, 90)).toBe(5_000)
    expect(getDeadlineMs({ startedAt: ts(0) }, 10)).toBe(10 * 60_000)
  })

  test('grace period matches firestore.rules', () => {
    const rules = readFileSync('firestore.rules', 'utf8')
    const m = rules.match(/deadlineAt \+ duration\.value\((\d+),\s*'s'\)/)
    expect(m, 'deadlineAt + duration.value(N, \'s\') in firestore.rules').not.toBeNull()
    expect(Number(m![1]) * 1000).toBe(GRACE_PERIOD_MS)
  })
})
