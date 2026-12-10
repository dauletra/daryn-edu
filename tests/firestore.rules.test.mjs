// Firestore Security Rules tests. Run against the emulator: npm run test:rules
import { readFileSync } from 'node:fs'
import { after, before, beforeEach, describe, test } from 'node:test'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'

let env

const as = (uid) => env.authenticatedContext(uid).firestore()
const anon = () => env.unauthenticatedContext().firestore()

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-edu-core',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})

after(async () => {
  await env?.cleanup()
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'users/admin'), { role: 'admin', name: 'Admin' })
    await setDoc(doc(db, 'users/mod1'), { role: 'moderator', name: 'Mod 1' })
    await setDoc(doc(db, 'users/mod2'), { role: 'moderator', name: 'Mod 2' })
    await setDoc(doc(db, 'users/modOff'), { role: 'moderator', name: 'Blocked', disabled: true })
    await setDoc(doc(db, 'users/st1'), { role: 'student', name: 'Student 1', classId: 'c1' })
    await setDoc(doc(db, 'users/st2'), { role: 'student', name: 'Student 2', classId: 'c1' })

    await setDoc(doc(db, 'classes/c1'), { name: '7A', studentIds: ['st1', 'st2'], assignedTests: ['t1'] })

    await setDoc(doc(db, 'testBanks/b1'), { name: 'Bank 1' })
    await setDoc(doc(db, 'testBanks/bLocked'), { name: 'Closed bank', locked: true })
    await setDoc(doc(db, 'tests/tLocked'), { createdBy: 'mod1', testBankId: 'bLocked', published: false })
    await setDoc(doc(db, 'tests/tLocked/questions/q1'), { text: '5+5', options: ['10'], correctIndex: 0 })

    await setDoc(doc(db, 'credentials/st1'), { password: 'secret12' })
    await setDoc(doc(db, 'openTests/tok123'), { testId: 't1', createdBy: 'mod1' })
    await setDoc(doc(db, 'subjects/sMine'), { name: 'Алгебра', createdBy: 'mod1' })
    await setDoc(doc(db, 'subjects/sLegacy'), { name: 'Физика' })

    await setDoc(doc(db, 'tests/t1'), { createdBy: 'mod1', testBankId: 'b1', published: true })
    await setDoc(doc(db, 'tests/t1/questions/q1'), { text: '1+1', options: ['1', '2'], correctIndex: 1 })
    await setDoc(doc(db, 'tests/tOff'), { createdBy: 'modOff', testBankId: 'b1', published: false })
    await setDoc(doc(db, 'tests/tShared'), { createdBy: 'mod1', testBankId: 'b1', shareToken: 'abc' })
    await setDoc(doc(db, 'tests/tShared/questions/q1'), { text: '2+2', options: ['4'], correctIndex: 0 })

    await setDoc(doc(db, 'results/st1_t1'), {
      studentId: 'st1', testId: 't1', testBankId: 'b1', status: 'in_progress',
      answers: [], events: [{ type: 'tab_hidden' }], score: 0,
    })
    await setDoc(doc(db, 'results/st2_t1'), {
      studentId: 'st2', testId: 't1', testBankId: 'b1', status: 'completed',
      answers: [], events: [], score: 80,
    })

    // Attempts with a deadline fixed at start (startTest writes deadlineAt)
    const now = Date.now()
    await setDoc(doc(db, 'results/st1_tLive'), {
      studentId: 'st1', testId: 'tLive', status: 'in_progress', answers: [],
      deadlineAt: Timestamp.fromMillis(now + 10 * 60_000),
    })
    await setDoc(doc(db, 'results/st1_tGrace'), {
      studentId: 'st1', testId: 'tGrace', status: 'in_progress', answers: [],
      deadlineAt: Timestamp.fromMillis(now - 10_000), // 10s past: inside the 30s grace
    })
    await setDoc(doc(db, 'results/st1_tLate'), {
      studentId: 'st1', testId: 'tLate', status: 'in_progress', answers: [],
      deadlineAt: Timestamp.fromMillis(now - 60_000), // past deadline + grace
    })

    // A test students have already started (startTest set inUse)
    await setDoc(doc(db, 'tests/tUsed'), { createdBy: 'mod1', testBankId: 'b1', published: false, inUse: true })
    await setDoc(doc(db, 'tests/tUsed/questions/q1'), { text: '3+3', options: ['5', '6'], correctIndex: 1 })
    await setDoc(doc(db, 'tests/tUsed/questions/q2'), { text: '1+2', options: ['3', '4'], correctIndex: 0 })
  })
})

describe('users', () => {
  test('moderator cannot make themselves admin', async () => {
    await assertFails(updateDoc(doc(as('mod1'), 'users/mod1'), { role: 'admin' }))
  })

  test('moderator cannot unblock a blocked moderator or block another one', async () => {
    await assertFails(updateDoc(doc(as('mod1'), 'users/modOff'), { disabled: false }))
    await assertFails(updateDoc(doc(as('mod1'), 'users/mod2'), { disabled: true }))
  })

  test('moderator cannot create admin or moderator accounts', async () => {
    await assertFails(setDoc(doc(as('mod1'), 'users/x'), { role: 'admin', name: 'X' }))
    await assertFails(setDoc(doc(as('mod1'), 'users/x'), { role: 'moderator', name: 'X' }))
  })

  test('moderator renames and moves students; accounts are created and deleted by functions', async () => {
    const db = as('mod1')
    await assertSucceeds(updateDoc(doc(db, 'users/st1'), { name: 'Renamed' }))
    await assertSucceeds(updateDoc(doc(db, 'users/st1'), { classId: '' }))
    await assertFails(setDoc(doc(db, 'users/new'), { role: 'student', name: 'New', classId: 'c1' }))
    await assertFails(deleteDoc(doc(db, 'users/st2')))
  })

  test('moderator cannot change a student email or store a password', async () => {
    const db = as('mod1')
    await assertFails(updateDoc(doc(db, 'users/st1'), { email: 'x@edu.test' }))
    await assertFails(updateDoc(doc(db, 'users/st1'), { plainPassword: '123456' }))
  })

  test('an account without a profile (self sign-up) reads nothing', async () => {
    const db = as('ghost')
    await assertFails(getDoc(doc(db, 'classes/c1')))
    await assertFails(getDoc(doc(db, 'tests/t1')))
    await assertFails(getDoc(doc(db, 'testBanks/b1')))
    await assertFails(getDoc(doc(db, 'subjects/sMine')))
    await assertFails(setDoc(doc(db, 'users/ghost'), { role: 'admin', name: 'G' }))
  })

  test('passwords: admin reads, nobody else; nobody writes from the client', async () => {
    await assertSucceeds(getDoc(doc(as('admin'), 'credentials/st1')))
    await assertFails(getDoc(doc(as('mod1'), 'credentials/st1')))
    await assertFails(getDoc(doc(as('st1'), 'credentials/st1')))
    await assertFails(setDoc(doc(as('admin'), 'credentials/st2'), { password: 'x' }))
  })

  test('moderator cannot turn a student into admin', async () => {
    await assertFails(updateDoc(doc(as('mod1'), 'users/st1'), { role: 'admin' }))
  })

  test('moderator cannot delete moderators', async () => {
    await assertFails(deleteDoc(doc(as('mod1'), 'users/mod2')))
  })

  test('moderator can read users', async () => {
    await assertSucceeds(getDocs(query(collection(as('mod1'), 'users'), where('role', '==', 'student'))))
  })

  test('admin blocks moderators (creates them through a function)', async () => {
    const db = as('admin')
    await assertFails(setDoc(doc(db, 'users/mod3'), { role: 'moderator', name: 'Mod 3' }))
    await assertSucceeds(updateDoc(doc(db, 'users/mod1'), { disabled: true }))
    await assertSucceeds(updateDoc(doc(db, 'users/modOff'), { disabled: false }))
  })

  test('student reads own profile only', async () => {
    await assertSucceeds(getDoc(doc(as('st1'), 'users/st1')))
    await assertFails(getDoc(doc(as('st1'), 'users/st2')))
  })
})

describe('blocked moderator', () => {
  test('cannot read users', async () => {
    await assertFails(getDoc(doc(as('modOff'), 'users/st1')))
  })

  test('cannot manage students, classes, results', async () => {
    const db = as('modOff')
    await assertFails(updateDoc(doc(db, 'users/st1'), { name: 'X' }))
    await assertFails(addDoc(collection(db, 'classes'), { name: '8B', studentIds: [], assignedTests: [] }))
    await assertFails(deleteDoc(doc(db, 'results/st2_t1')))
  })

  test('cannot edit own test or its questions', async () => {
    const db = as('modOff')
    await assertFails(updateDoc(doc(db, 'tests/tOff'), { published: true }))
    await assertFails(addDoc(collection(db, 'tests/tOff/questions'), { text: 'q', options: [], correctIndex: 0 }))
  })

  test('can still read own profile (client shows the blocked message)', async () => {
    await assertSucceeds(getDoc(doc(as('modOff'), 'users/modOff')))
  })
})

describe('results', () => {
  test('student auto-saves answers', async () => {
    await assertSucceeds(updateDoc(doc(as('st1'), 'results/st1_t1'), {
      answers: [{ questionId: 'q1', selectedIndex: 1 }],
    }))
  })

  test('student cannot wipe the anti-cheating log', async () => {
    await assertFails(updateDoc(doc(as('st1'), 'results/st1_t1'), { events: [] }))
  })

  test('student cannot change denormalized fields or score', async () => {
    const db = as('st1')
    await assertFails(updateDoc(doc(db, 'results/st1_t1'), { testBankId: 'other' }))
    await assertFails(updateDoc(doc(db, 'results/st1_t1'), { score: 100 }))
    await assertFails(updateDoc(doc(db, 'results/st1_t1'), { answers: [], status: 'completed' }))
  })

  test('student cannot update a completed or foreign result', async () => {
    await assertFails(updateDoc(doc(as('st2'), 'results/st2_t1'), { answers: [] }))
    await assertFails(updateDoc(doc(as('st2'), 'results/st1_t1'), { answers: [] }))
  })

  test('student auto-saves before the deadline and within the grace period', async () => {
    const db = as('st1')
    const answers = [{ questionId: 'q1', selectedIndex: 0 }]
    await assertSucceeds(updateDoc(doc(db, 'results/st1_tLive'), { answers }))
    await assertSucceeds(updateDoc(doc(db, 'results/st1_tGrace'), { answers }))
  })

  test('student cannot write answers after deadline + grace', async () => {
    await assertFails(updateDoc(doc(as('st1'), 'results/st1_tLate'), {
      answers: [{ questionId: 'q1', selectedIndex: 0 }],
    }))
  })

  test('student cannot move the deadline', async () => {
    await assertFails(updateDoc(doc(as('st1'), 'results/st1_tLate'), {
      deadlineAt: Timestamp.fromMillis(Date.now() + 3_600_000),
    }))
  })

  test('students read no results (graded answers are the key), staff read any', async () => {
    await assertFails(getDoc(doc(as('st1'), 'results/st1_t1')))
    await assertFails(getDoc(doc(as('st2'), 'results/st2_t1')))
    await assertFails(getDoc(doc(as('st1'), 'results/st1_nothing')))
    await assertSucceeds(getDoc(doc(as('mod1'), 'results/st2_t1')))
    await assertSucceeds(getDoc(doc(as('mod2'), 'results/st2_t1')))
  })

  test('an attempt is reset by the test author or admin only', async () => {
    await assertFails(deleteDoc(doc(as('mod2'), 'results/st2_t1')))
    await assertSucceeds(deleteDoc(doc(as('mod1'), 'results/st2_t1')))
    await assertSucceeds(deleteDoc(doc(as('admin'), 'results/st1_t1')))
  })
})

describe('open tests', () => {
  test('the author opens access to own test only, with clean fields', async () => {
    const db = as('mod1')
    await assertSucceeds(setDoc(doc(db, 'openTests/newtok'), { testId: 't1', createdBy: 'mod1' }))
    await assertFails(setDoc(doc(as('mod2'), 'openTests/t2'), { testId: 't1', createdBy: 'mod2' }))
    await assertFails(setDoc(doc(db, 'openTests/t3'), { testId: 't1', createdBy: 'mod2' }))
    await assertFails(setDoc(doc(db, 'openTests/t4'), { testId: 't1', createdBy: 'mod1', extra: 1 }))
  })

  test('tokens are visible to staff only; the author or admin closes access', async () => {
    await assertSucceeds(getDoc(doc(as('mod2'), 'openTests/tok123')))
    await assertFails(getDoc(doc(as('st1'), 'openTests/tok123')))
    await assertFails(getDoc(doc(anon(), 'openTests/tok123')))
    await assertFails(getDocs(query(collection(as('st1'), 'openTests'), where('testId', '==', 't1'))))
    await assertFails(deleteDoc(doc(as('mod2'), 'openTests/tok123')))
    await assertSucceeds(deleteDoc(doc(as('mod1'), 'openTests/tok123')))
  })

  test('questions are not readable without auth even if the test was shared the old way', async () => {
    await assertFails(getDoc(doc(anon(), 'tests/tShared/questions/q1')))
    await assertFails(getDoc(doc(anon(), 'tests/tShared')))
    await assertFails(getDoc(doc(as('st1'), 'tests/tShared/questions/q1')))
  })
})

describe('locked bank', () => {
  test('moderator cannot change tests or questions of a closed bank', async () => {
    const db = as('mod1')
    await assertFails(updateDoc(doc(db, 'tests/tLocked'), { published: true }))
    await assertFails(deleteDoc(doc(db, 'tests/tLocked')))
    await assertFails(addDoc(collection(db, 'tests/tLocked/questions'), { text: 'q', options: ['a'], correctIndex: 0 }))
    await assertFails(updateDoc(doc(db, 'tests/tLocked/questions/q1'), { text: 'x' }))
    await assertFails(setDoc(doc(db, 'tests/tNewLocked'), { createdBy: 'mod1', testBankId: 'bLocked' }))
    await assertFails(updateDoc(doc(db, 'tests/t1'), { testBankId: 'bLocked' }))
  })

  test('admin still edits a closed bank', async () => {
    const db = as('admin')
    await assertSucceeds(updateDoc(doc(db, 'tests/tLocked'), { published: true }))
    await assertSucceeds(updateDoc(doc(db, 'tests/tLocked/questions/q1'), { text: 'x' }))
  })

  test('moderator creates tests in an open bank as themselves only', async () => {
    await assertSucceeds(setDoc(doc(as('mod1'), 'tests/tNew2'), { createdBy: 'mod1', testBankId: 'b1' }))
    await assertFails(setDoc(doc(as('mod1'), 'tests/tNew3'), { createdBy: 'mod2', testBankId: 'b1' }))
    await assertFails(updateDoc(doc(as('mod1'), 'tests/t1'), { createdBy: 'mod2' }))
  })
})

describe('subjects', () => {
  test('a moderator deletes own subjects; someone else\'s or legacy — admin only', async () => {
    await assertFails(deleteDoc(doc(as('mod2'), 'subjects/sMine')))
    await assertFails(deleteDoc(doc(as('mod1'), 'subjects/sLegacy')))
    await assertSucceeds(deleteDoc(doc(as('mod1'), 'subjects/sMine')))
    await assertSucceeds(deleteDoc(doc(as('admin'), 'subjects/sLegacy')))
  })
})

describe('tests and questions', () => {
  test('admin edits and deletes questions of a moderator test', async () => {
    const db = as('admin')
    await assertSucceeds(addDoc(collection(db, 'tests/t1/questions'), { text: 'q', options: [], correctIndex: 0 }))
    await assertSucceeds(updateDoc(doc(db, 'tests/t1/questions/q1'), { text: 'edited' }))
    await assertSucceeds(deleteDoc(doc(db, 'tests/t1/questions/q1')))
  })

  test('admin deletes a moderator test with its questions in one batch (deleteTest)', async () => {
    const db = as('admin')
    const batch = writeBatch(db)
    batch.delete(doc(db, 'tests/t1/questions/q1'))
    batch.delete(doc(db, 'tests/t1'))
    await assertSucceeds(batch.commit())
  })

  test('author moderator edits own questions, other moderator cannot', async () => {
    await assertSucceeds(addDoc(collection(as('mod1'), 'tests/t1/questions'), { text: 'q', options: [], correctIndex: 0 }))
    await assertFails(addDoc(collection(as('mod2'), 'tests/t1/questions'), { text: 'q', options: [], correctIndex: 0 }))
    await assertFails(deleteDoc(doc(as('mod2'), 'tests/t1/questions/q1')))
  })

  test('moderator updates own test only', async () => {
    await assertSucceeds(updateDoc(doc(as('mod1'), 'tests/t1'), { published: false }))
    await assertFails(updateDoc(doc(as('mod2'), 'tests/t1'), { published: false }))
  })

  test('test in use: author fixes the wording, not options or the answer key', async () => {
    const db = as('mod1')
    await assertSucceeds(updateDoc(doc(db, 'tests/tUsed/questions/q1'), { text: '3 + 3 = ?' }))
    await assertFails(updateDoc(doc(db, 'tests/tUsed/questions/q1'), { correctIndex: 0 }))
    await assertFails(updateDoc(doc(db, 'tests/tUsed/questions/q1'), { options: ['6', '5'] }))
    await assertFails(updateDoc(doc(as('admin'), 'tests/tUsed/questions/q1'), { correctIndex: 0 }))
  })

  test('test in use: a single question cannot be deleted, new ones can be added', async () => {
    await assertFails(deleteDoc(doc(as('mod1'), 'tests/tUsed/questions/q1')))
    await assertFails(deleteDoc(doc(as('admin'), 'tests/tUsed/questions/q1')))
    await assertSucceeds(addDoc(collection(as('mod1'), 'tests/tUsed/questions'), { text: 'q', options: ['a'], correctIndex: 0 }))
  })

  test('test in use: deleting the whole test with its questions still works (deleteTest)', async () => {
    const db = as('mod1')
    const batch = writeBatch(db)
    batch.delete(doc(db, 'tests/tUsed/questions/q1'))
    batch.delete(doc(db, 'tests/tUsed/questions/q2'))
    batch.delete(doc(db, 'tests/tUsed'))
    await assertSucceeds(batch.commit())
  })

  test('test not in use: questions are fully editable', async () => {
    const db = as('mod1')
    await assertSucceeds(updateDoc(doc(db, 'tests/t1/questions/q1'), { correctIndex: 0, options: ['2', '1'] }))
    await assertSucceeds(deleteDoc(doc(db, 'tests/t1/questions/q1')))
  })

  test('clients cannot set or clear inUse', async () => {
    await assertFails(updateDoc(doc(as('mod1'), 'tests/tUsed'), { inUse: false }))
    await assertFails(updateDoc(doc(as('admin'), 'tests/tUsed'), { inUse: false }))
    await assertFails(updateDoc(doc(as('mod1'), 'tests/t1'), { inUse: true }))
    await assertFails(setDoc(doc(as('mod1'), 'tests/tNew'), { createdBy: 'mod1', inUse: true }))
    await assertSucceeds(setDoc(doc(as('mod1'), 'tests/tNew'), { createdBy: 'mod1', published: false }))
    await assertSucceeds(updateDoc(doc(as('mod1'), 'tests/tUsed'), { published: true }))
  })

  test('student reads tests but not questions', async () => {
    await assertSucceeds(getDoc(doc(as('st1'), 'tests/t1')))
    await assertFails(getDoc(doc(as('st1'), 'tests/t1/questions/q1')))
    await assertFails(getDoc(doc(anon(), 'tests/t1/questions/q1')))
  })
})

// Запросы клиента, которые читают только нужное (services/db/byIds.ts, stats.ts):
// правила должны их пропускать, иначе экраны персонала и ученика сломаются.
describe('targeted queries', () => {
  test('staff read users by id; a student cannot list classmates', async () => {
    const byIds = (db) => getDocs(query(collection(db, 'users'), where(documentId(), 'in', ['st1', 'st2'])))
    await assertSucceeds(byIds(as('mod1')))
    await assertSucceeds(byIds(as('admin')))
    await assertFails(byIds(as('st1')))
  })

  test('a student reads assigned tests by id', async () => {
    const snap = await assertSucceeds(
      getDocs(query(collection(as('st1'), 'tests'), where(documentId(), 'in', ['t1', 'tOff']))),
    )
    if (snap.size !== 2) throw new Error(`expected 2 tests, got ${snap.size}`)
  })

  test('admin counts for the dashboard; a student cannot count users', async () => {
    const db = as('admin')
    await assertSucceeds(getCountFromServer(query(collection(db, 'users'), where('role', '==', 'student'))))
    await assertSucceeds(getCountFromServer(query(collection(db, 'classes'), where('archived', '==', true))))
    await assertSucceeds(getCountFromServer(query(collection(db, 'tests'), where('testBankId', '==', 'b1'), where('published', '==', true))))
    await assertFails(getCountFromServer(query(collection(as('st1'), 'users'), where('role', '==', 'student'))))
  })

  test('staff count questions; a student cannot', async () => {
    const q = (db) => getCountFromServer(query(collection(db, 'tests/t1/questions'), where('voided', '==', true)))
    await assertSucceeds(q(as('mod1')))
    await assertFails(q(as('st1')))
  })
})
