import { describe, expect, it } from 'vitest'
import { pendingStudents, questionStats } from '../../src/utils/testResultInsights'

describe('pendingStudents', () => {
  const classes = [
    { id: 'b', name: '9Ә', studentIds: ['s4', 's5'], assignedTests: ['t1'] },
    { id: 'a', name: '9А', studentIds: ['s1', 's2', 's3'], assignedTests: ['t1'] },
    { id: 'c', name: '10А', studentIds: ['s6'], assignedTests: ['t2'] },
    { id: 'old', name: '8А', studentIds: ['s7'], assignedTests: ['t1'], archived: true },
  ]

  it('lists students of current classes with the test, minus finished and absent, started first', () => {
    const results = [
      { studentId: 's1', status: 'completed' as const },
      { studentId: 's3', status: 'in_progress' as const },
    ]
    expect(pendingStudents(classes, 't1', results, ['s5'])).toEqual([
      { studentId: 's3', classId: 'a', inProgress: true },
      { studentId: 's2', classId: 'a', inProgress: false },
      { studentId: 's4', classId: 'b', inProgress: false },
    ])
  })
})

describe('questionStats', () => {
  const questions = [
    { id: 'q1', text: 'Q1', options: ['a', 'b', 'c'], correctIndex: 0 },
    { id: 'q2', text: 'Q2', options: ['a', 'b'], correctIndex: 1 },
    { id: 'q3', text: 'Q3', options: ['a', 'b'], correctIndex: 0, voided: true },
  ]
  const results = [
    {
      status: 'completed' as const,
      questionIds: ['q1', 'q2', 'q3'],
      // q1 shown as [c, a, b]: shuffled 1 → original 0 (correct)
      optionsMap: { q1: [2, 0, 1] },
      answers: [
        { questionId: 'q1', selectedIndex: 1, correct: true },
        { questionId: 'q2', selectedIndex: 0, correct: false },
        { questionId: 'q3', selectedIndex: 0, correct: false, voided: true },
      ],
    },
    {
      status: 'completed' as const,
      questionIds: ['q1', 'q2'],
      answers: [
        { questionId: 'q1', selectedIndex: 2, correct: false },
        { questionId: 'q2', selectedIndex: -1, correct: false },
      ],
    },
    { status: 'in_progress' as const, questionIds: ['q1'], answers: [{ questionId: 'q1', selectedIndex: 0 }] },
  ]

  it('counts correct answers and maps picks back to the original options, hardest first', () => {
    const stats = questionStats(results, questions)
    expect(stats.map((s) => [s.question.id, s.attempts, s.correct, s.unanswered, s.picks, s.pct])).toEqual([
      ['q2', 2, 0, 1, [1, 0], 0],
      ['q1', 2, 1, 0, [1, 0, 1], 50],
    ])
  })
})
