// Тестовые данные для локальных эмуляторов (npm run emulators → npm run seed:emulator).
// Работает ТОЛЬКО с эмуляторами проекта demo-edu-core — к реальному Firebase не подключается.
//
// Тестовые аккаунты (пароль у всех: test1234):
//   admin@test.kz         — әкімші
//   moderator@test.kz     — модератор (автор тестов)
//   moderator2@test.kz    — модератор-әріптес
//   student1@test.kz      — оқушы 9А, тесттер әлі тапсырылмаған
//   student2..12@test.kz  — оқушылар 9А (математика тапсырылған)
//   student13..20@test.kz — 9Ә, student21..26@test.kz — 10А

import { createRequire } from 'node:module'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'

// firebase-admin установлен в functions/
const require = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const { getFirestore, Timestamp } = require('firebase-admin/firestore')

const PROJECT_ID = 'demo-edu-core'
const PASSWORD = 'test1234'
const ACADEMIC_YEAR = 2026

initializeApp({ projectId: PROJECT_ID })
const auth = getAuth()
const db = getFirestore()

const now = Date.now()
const ts = (minutesAgo) => Timestamp.fromMillis(now - minutesAgo * 60_000)

async function clearAll() {
  // REST-эндпоинты эмуляторов для полной очистки
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' })
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' })
}

async function createUser(uid, email, name, role, extra = {}) {
  await auth.createUser({ uid, email, password: PASSWORD, displayName: name })
  await db.doc(`users/${uid}`).set({
    name,
    email,
    role,
    createdAt: ts(60 * 24 * 30),
    ...(role === 'student' ? { plainPassword: PASSWORD } : {}),
    ...extra,
  })
}

const NAMES = [
  'Айдана Серікқызы', 'Нұрлан Бекұлы', 'Әсел Төлегенова', 'Ерасыл Қайратұлы', 'Дана Жұмабаева',
  'Бауыржан Оспанов', 'Аружан Мұратқызы', 'Тимур Ахметов', 'Жансая Нұрланқызы', 'Арман Сейітов',
  'Мадина Әбдірахманова', 'Санжар Ғабитұлы', 'Аяулым Қасымова', 'Ислам Тұрсынов', 'Томирис Бақытжанқызы',
  'Алихан Ержанұлы', 'Камила Исаева', 'Даниял Мейрамұлы', 'Ақерке Саматқызы', 'Нұрислам Жақыпов',
  'Інжу Ерболқызы', 'Мирас Абзалов', 'Әлинұр Қанатұлы', 'Сабина Рахимова', 'Ернұр Болатұлы',
  'Гүлназ Есенова',
]

const MATH_QUESTIONS = [
  ['$x^2 - 5x + 6 = 0$ теңдеуінің түбірлерін табыңыз.', ['$2$ және $3$', '$-2$ және $-3$', '$1$ және $6$', '$-1$ және $6$'], 0],
  ['$\\sqrt{144}$ неге тең?', ['$11$', '$12$', '$14$', '$72$'], 1],
  ['$2^{10}$ мәні:', ['$512$', '$1000$', '$1024$', '$2048$'], 2],
  ['Тікбұрышты үшбұрыштың катеттері $3$ және $4$. Гипотенузасы:', ['$5$', '$6$', '$7$', '$\\sqrt{7}$'], 0],
  ['$\\frac{3}{4} + \\frac{1}{6}$ қосындысы:', ['$\\frac{4}{10}$', '$\\frac{11}{12}$', '$\\frac{5}{6}$', '$1$'], 1],
  ['$y = 2x + 3$ функциясының графигі $Oy$ осін қай нүктеде қияды?', ['$(0; 2)$', '$(3; 0)$', '$(0; 3)$', '$(-1{,}5; 0)$'], 2],
  ['Шеңбердің радиусы $5$ см. Ұзындығы ($\\pi \\approx 3{,}14$):', ['$15{,}7$ см', '$31{,}4$ см', '$78{,}5$ см', '$10$ см'], 1],
  ['$(a + b)^2$ өрнегінің жіктелуі:', ['$a^2 + b^2$', '$a^2 + 2ab + b^2$', '$a^2 - 2ab + b^2$', '$2a + 2b$'], 1],
  ['Арифметикалық прогрессия: $a_1 = 3$, $d = 4$. $a_{10}$ = ?', ['$39$', '$40$', '$43$', '$37$'], 0],
  ['$\\log_2 32$ мәні:', ['$4$', '$5$', '$6$', '$16$'], 1],
  ['$|{-7}| + |3|$ = ?', ['$-4$', '$4$', '$10$', '$-10$'], 2],
  ['$3x - 7 = 11$ болса, $x$ = ?', ['$6$', '$\\frac{4}{3}$', '$18$', '$5$'], 0],
]

const CHEM_QUESTIONS = [
  ['Судың химиялық формуласы:', ['H₂O', 'H₂O₂', 'HO', 'OH₂'], 0],
  ['Натрийдің реттік нөмірі:', ['10', '11', '12', '23'], 1],
  ['Қай металл сумен белсенді әрекеттеседі?', ['Мыс', 'Күміс', 'Калий', 'Алтын'], 2],
  ['NaCl қандай байланыс түрі?', ['Ковалентті полюссіз', 'Иондық', 'Металдық', 'Сутектік'], 1],
  ['Күкірт қышқылының формуласы:', ['HCl', 'HNO₃', 'H₂SO₄', 'H₃PO₄'], 2],
  ['Оттектің салыстырмалы атомдық массасы:', ['8', '16', '32', '12'], 1],
  ['AgCl суда:', ['Жақсы ериді', 'Аз ериді', 'Ерімейді', 'Әрекеттеседі'], 2],
  ['Галогендерге жатпайтын элемент:', ['Фтор', 'Хлор', 'Йод', 'Күкірт'], 3],
]

const PHYS_QUESTIONS = [
  ['Ньютонның екінші заңы:', ['$F = ma$', '$E = mc^2$', '$p = mv$', '$A = Fs$'], 0],
  ['Жылдамдықтың ХБЖ-дағы өлшем бірлігі:', ['км/сағ', 'м/с', 'м/с²', 'Н'], 1],
  ['Еркін түсу үдеуі жуықтап:', ['$9{,}8$ м/с²', '$8{,}9$ м/с²', '$98$ м/с²', '$1$ м/с²'], 0],
]

async function seed() {
  await clearAll()

  // --- Пользователи ---
  await createUser('admin', 'admin@test.kz', 'Әкімші Тестов', 'admin')
  await createUser('mod1', 'moderator@test.kz', 'Әлия Сапарова', 'moderator')
  await createUser('mod2', 'moderator2@test.kz', 'Ғалым Омаров', 'moderator')

  const classes = [
    { id: 'c9a', name: '9А', classLevel: 9, students: NAMES.slice(0, 12) },
    { id: 'c9b', name: '9Ә', classLevel: 9, students: NAMES.slice(12, 20) },
    { id: 'c10a', name: '10А', classLevel: 10, students: NAMES.slice(20, 26) },
  ]
  let n = 0
  for (const cls of classes) {
    cls.studentIds = []
    for (const name of cls.students) {
      n++
      const uid = `s${n}`
      await createUser(uid, `student${n}@test.kz`, name, 'student', { classId: cls.id })
      cls.studentIds.push(uid)
    }
  }
  // Выпускник — для вкладки «Түлектер»
  await createUser('grad1', 'graduate1@test.kz', 'Ержан Түлеков', 'student', {
    classId: '', graduated: true, graduationYear: ACADEMIC_YEAR,
  })

  // --- Предметы ---
  const subjects = { math: 'Математика', chem: 'Химия', phys: 'Физика' }
  for (const [id, name] of Object.entries(subjects)) {
    await db.doc(`subjects/${id}`).set({ name, createdBy: 'mod1', createdAt: ts(60 * 24 * 60) })
  }

  // --- Банки тестов ---
  await db.doc('testBanks/bank1').set({ name: 'Әкімшілік бақылау', quarter: 1, academicYear: ACADEMIC_YEAR, createdAt: ts(60 * 24 * 20) })
  await db.doc('testBanks/bank0').set({ name: 'Әкімшілік бақылау', quarter: 4, academicYear: ACADEMIC_YEAR - 1, locked: true, createdAt: ts(60 * 24 * 200) })

  // --- Тесты и вопросы ---
  const tests = [
    { id: 'tMath9', subjectId: 'math', classLevel: 9, createdBy: 'mod1', published: true, timeLimit: 40, questions: MATH_QUESTIONS, questionCount: 10, allowCalculator: true },
    { id: 'tChem9', subjectId: 'chem', classLevel: 9, createdBy: 'mod1', published: true, timeLimit: 30, questions: CHEM_QUESTIONS, questionCount: 8, allowPeriodicTable: true, allowSolubilityTable: true, allowActivitySeries: true },
    { id: 'tPhys9', subjectId: 'phys', classLevel: 9, createdBy: 'mod2', published: false, timeLimit: 30, questions: PHYS_QUESTIONS, questionCount: 3 },
    { id: 'tMath10', subjectId: 'math', classLevel: 10, createdBy: 'mod1', published: true, timeLimit: 40, questions: MATH_QUESTIONS.slice(0, 8), questionCount: 8, allowCalculator: true },
  ]
  for (const t of tests) {
    const subject = subjects[t.subjectId]
    const { id, questions, ...rest } = t
    await db.doc(`tests/${id}`).set({
      ...rest,
      title: `${subject} - ${t.classLevel} сын. - Нұсқа 1`,
      testBankId: 'bank1',
      subject,
      language: 'kz',
      variantNumber: 1,
      createdAt: ts(60 * 24 * 10),
    })
    for (let i = 0; i < questions.length; i++) {
      const [text, options, correctIndex] = questions[i]
      await db.doc(`tests/${id}/questions/q${i + 1}`).set({ text, options, correctIndex, createdAt: ts(60 * 24 * 10) })
    }
  }

  // --- Классы ---
  const assigned = { c9a: ['tMath9', 'tChem9'], c9b: ['tMath9'], c10a: ['tMath10'] }
  for (const cls of classes) {
    await db.doc(`classes/${cls.id}`).set({
      name: cls.name,
      classLevel: cls.classLevel,
      studentIds: cls.studentIds,
      assignedTests: assigned[cls.id],
      activeBankId: 'bank1',
      academicYear: ACADEMIC_YEAR,
      createdBy: 'mod1',
    })
  }

  // --- Результаты: 9А математика (кроме student1), 9Ә частично ---
  const mathTest = tests[0]
  const EVENT_TYPES = ['tab_hidden', 'window_blur', 'fullscreen_exit', 'copy_attempt']
  const resultFor = async (uid, cls, test, idx) => {
    const qs = test.questions.slice(0, test.questionCount)
    const questionIds = qs.map((_, i) => `q${i + 1}`)
    // Детерминированный «уровень» ученика: от 30% до 100%
    const skill = 0.3 + ((idx * 37) % 71) / 100
    const answers = qs.map(([, , correctIndex], i) => {
      const correct = ((i * 13 + idx * 7) % 100) / 100 < skill
      return { questionId: questionIds[i], selectedIndex: correct ? correctIndex : (correctIndex + 1) % 4, correct }
    })
    const correctCount = answers.filter((a) => a.correct).length
    const startedMin = 60 * 24 * 3 + idx * 7
    const events = Array.from({ length: idx % 4 === 0 ? 0 : idx % 5 }, (_, k) => ({
      type: EVENT_TYPES[(idx + k) % EVENT_TYPES.length],
      at: ts(startedMin - 2 - k * 3),
    }))
    await db.doc(`results/${uid}_${test.id}`).set({
      testId: test.id,
      studentId: uid,
      classId: cls.id,
      quarter: `${ACADEMIC_YEAR}-Q1`,
      year: ACADEMIC_YEAR,
      classLevel: test.classLevel,
      subjectId: test.subjectId,
      subject: subjects[test.subjectId],
      testBankId: 'bank1',
      questionIds,
      shuffledQuestions: qs.map(([text, options], i) => ({ id: questionIds[i], text, options })),
      optionsMap: Object.fromEntries(questionIds.map((q) => [q, [0, 1, 2, 3]])),
      startedAt: ts(startedMin),
      submittedAt: ts(startedMin - 25),
      status: 'completed',
      answers,
      events,
      device: idx % 6 === 0 ? 'tablet' : 'desktop',
      wrongQuestionIds: answers.filter((a) => !a.correct).map((a) => a.questionId),
      correctCount,
      total: qs.length,
      score: Math.round((correctCount / qs.length) * 100),
    })
  }
  const c9a = classes[0]
  for (let i = 1; i < c9a.studentIds.length; i++) await resultFor(c9a.studentIds[i], c9a, mathTest, i)
  const c9b = classes[1]
  for (let i = 0; i < 6; i++) await resultFor(c9b.studentIds[i], c9b, mathTest, i + 20)

  console.log(`Готово: ${n + 4} пользователей, ${tests.length} теста, ${c9a.studentIds.length - 1 + 6} результатов.`)
  console.log('Вход: admin@test.kz / moderator@test.kz / student1@test.kz, пароль test1234')
}

seed().then(() => process.exit(0), (err) => {
  console.error(err)
  process.exit(1)
})
