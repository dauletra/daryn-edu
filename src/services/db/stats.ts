import { collection, getCountFromServer, query, where, type Query } from 'firebase/firestore'
import { db } from '@/services/firebase'

export interface DashboardCounts {
  moderators: number
  /** Без выпускников. */
  students: number
  /** Без архивных (прошлых учебных лет). */
  classes: number
  tests: number
}

const count = async (q: Query) => (await getCountFromServer(q)).data().count

/**
 * Числа для дашборда админа: агрегатные запросы (≈1 read на 1000 документов)
 * вместо загрузки четырёх коллекций целиком.
 * «Не выпускник» и «не архивный» считаются вычитанием: у старых документов
 * этих полей нет, а `!=` такие документы не находит.
 */
export async function getDashboardCounts(): Promise<DashboardCounts> {
  const users = collection(db, 'users')
  const classes = collection(db, 'classes')
  const [moderators, students, graduates, allClasses, archived, tests] = await Promise.all([
    count(query(users, where('role', '==', 'moderator'))),
    count(query(users, where('role', '==', 'student'))),
    count(query(users, where('role', '==', 'student'), where('graduated', '==', true))),
    count(classes),
    count(query(classes, where('archived', '==', true))),
    count(collection(db, 'tests')),
  ])
  return { moderators, students: students - graduates, classes: allClasses - archived, tests }
}

export interface BankTestCounts {
  total: number
  published: number
}

/** Сколько тестов (и опубликованных) в каждом банке — счётчики вместо загрузки всех тестов. */
export async function getBankTestCounts(bankIds: readonly string[]): Promise<Map<string, BankTestCounts>> {
  const tests = collection(db, 'tests')
  const rows = await Promise.all(
    bankIds.map(async (bankId) => {
      const [total, published] = await Promise.all([
        count(query(tests, where('testBankId', '==', bankId))),
        count(query(tests, where('testBankId', '==', bankId), where('published', '==', true))),
      ])
      return [bankId, { total, published }] as const
    }),
  )
  return new Map(rows)
}

/**
 * Завершённые попытки по классам в банке — для главной админа (кто сколько сдал).
 * Счётчик на класс (≈1 read), а не загрузка всех результатов тоқсана.
 */
export async function getCompletedCountsByClass(
  bankId: string,
  classIds: readonly string[],
): Promise<Map<string, number>> {
  const results = collection(db, 'results')
  const rows = await Promise.all(
    classIds.map(async (classId) => [
      classId,
      await count(query(
        results,
        where('status', '==', 'completed'),
        where('testBankId', '==', bankId),
        where('classId', '==', classId),
      )),
    ] as const),
  )
  return new Map(rows)
}

/** Завершённые попытки по тестам — для списка тестов модератора. Счётчик на тест (≈1 read). */
export async function getCompletedCountsByTest(testIds: readonly string[]): Promise<Map<string, number>> {
  const results = collection(db, 'results')
  const rows = await Promise.all(
    testIds.map(async (testId) => [
      testId,
      await count(query(results, where('testId', '==', testId), where('status', '==', 'completed'))),
    ] as const),
  )
  return new Map(rows)
}
