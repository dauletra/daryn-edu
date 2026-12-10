import type { Timestamp } from 'firebase/firestore'

export type UserRole = 'admin' | 'moderator' | 'student'

export type ClassLevel = 7 | 8 | 9 | 10 | 11

export const LANGUAGES = [
  { value: 'kz', label: 'Қазақша' },
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
] as const

export type Language = typeof LANGUAGES[number]['value']

/** Fields shared by every user role. */
interface BaseUser {
  uid: string
  name: string
  email: string
  createdAt: Timestamp | Date
}

export interface AdminUser extends BaseUser {
  role: 'admin'
}

export interface ModeratorUser extends BaseUser {
  role: 'moderator'
  /** Set by admin to revoke access without deleting the account. */
  disabled?: boolean
}

export interface StudentUser extends BaseUser {
  role: 'student'
  /** Empty string when student has been removed from a class. */
  classId?: string
  /** Stored plain so admins/moderators can hand out credentials; never expose to other students. */
  /**
   * Legacy: the password in plain text, readable by every moderator. Moved to
   * admin-only credentials/{uid} by the one-time nightly migration; never written now.
   */
  plainPassword?: string
  /** Set by the academic-year transition for 11th graders; login is disabled. */
  graduated?: boolean
  /** Start year of the academic year that begins right after graduation. */
  graduationYear?: number
}

/**
 * Discriminated union over `role`.
 * Narrow with `user.role === 'student'` or the `isStudent`/`isModerator`/`isAdmin` helpers below.
 */
export type AppUser = AdminUser | ModeratorUser | StudentUser

export const isAdmin = (u: AppUser): u is AdminUser => u.role === 'admin'
export const isModerator = (u: AppUser): u is ModeratorUser => u.role === 'moderator'
export const isStudent = (u: AppUser): u is StudentUser => u.role === 'student'

export interface Subject {
  id: string
  name: string
  createdBy: string
  createdAt: Timestamp | Date
}

export interface Class {
  id: string
  name: string
  classLevel?: ClassLevel
  studentIds: string[]
  assignedTests: string[]
  createdBy?: string
  activeBankId?: string
  /**
   * Start year of the academic year (2025 = 2025–2026), same as TestBank.academicYear.
   * Missing on classes created before the first academic-year transition.
   */
  academicYear?: number
  /** Past academic year: read-only history, studentIds frozen as of the year end. */
  archived?: boolean
  /** The same class in the previous academic year (set by the transition). */
  previousClassId?: string
}

export interface TestBank {
  id: string
  name: string
  quarter: 1 | 2 | 3 | 4
  academicYear: number
  /** Closed by admin: moderators can't create or change tests in it. Missing = open. */
  locked?: boolean
  createdAt: Timestamp | Date
}

export interface Test {
  id: string
  title: string
  testBankId: string
  classLevel: ClassLevel
  subject: string
  subjectId: string
  language: string
  variantNumber: number
  createdBy: string
  published: boolean
  /** Legacy open-link token (old /open-test/<testId> links); now kept in openTests/{token}. */
  shareToken?: string
  timeLimit: number
  questionCount: number
  allowCalculator?: boolean
  allowPeriodicTable?: boolean
  allowSolubilityTable?: boolean
  allowActivitySeries?: boolean
  /** Source test ID when the test was copied from another bank. */
  copiedFrom?: string
  /**
   * Set by startTest when the first student starts the test (server-only field).
   * From then on question options/answer key are frozen in firestore.rules:
   * only the wording can be edited, the key is fixed via amendQuestion.
   */
  inUse?: boolean
  createdAt: Timestamp | Date
}

export interface StudentAbsence {
  id: string
  studentId: string
  classId: string
  testId: string
  reason: string
  markedBy: string
  createdAt: Timestamp | Date
}

export interface Question {
  id: string
  text: string
  options: string[]
  correctIndex: number
  /** Excluded from grading and from the total; new attempts don't get it (see amendQuestion). */
  voided?: boolean
  /** Audit log of fixes made via amendQuestion. */
  amendments?: QuestionAmendment[]
  createdAt: Timestamp | Date
}

export interface QuestionAmendment {
  action: 'setCorrect' | 'void' | 'restore'
  by: string
  at: Timestamp | Date
  /** setCorrect: previous and new correctIndex */
  from?: number
  to?: number
}

/** Question data sent to students (no correctIndex) */
export interface StudentQuestion {
  id: string
  text: string
  options: string[]
}

export interface Answer {
  questionId: string
  selectedIndex: number
  correct?: boolean // Set server-side during grading
  /** The question was voided: not counted in the score. */
  voided?: boolean
}

/** Anti-cheating events the client reports via logTestEvent during testing. */
export type ClientTestEventType =
  | 'fullscreen_exit'
  | 'tab_hidden'
  | 'window_blur'
  | 'copy_attempt'
  | 'paste_attempt'
  | 'context_menu'
  | 'back_attempt'
  | 'devtools_shortcut'
  | 'print_attempt'

/**
 * Audit events stored in TestResult.events.
 * 'late_answers' is added server-side when answers were written after the time limit.
 */
export type TestEventType = ClientTestEventType | 'late_answers'

export interface TestEvent {
  type: TestEventType
  at: Timestamp | Date
}

export type DeviceType = 'desktop' | 'tablet' | 'phone'

export interface TestResult {
  id: string
  testId: string
  studentId: string
  classId: string
  quarter: string
  year: number
  // Denormalized from Test for analytics queries
  classLevel: ClassLevel
  subjectId: string
  subject: string
  testBankId: string
  startedAt: Timestamp | Date
  submittedAt?: Timestamp | Date
  status: 'in_progress' | 'completed'
  questionIds: string[]
  /** What the student sees — shuffled options, stored once at test start */
  shuffledQuestions?: StudentQuestion[]
  /** map[shuffledPos] = originalPos — used only for server-side grading */
  optionsMap?: Record<string, number[]>
  answers: Answer[]
  /** Audit trail of anti-cheating events (tab switches, copy attempts, etc.). */
  events?: TestEvent[]
  /** Устройство, с которого начат тест (пишет startTest; у старых результатов нет). */
  device?: DeviceType
  wrongQuestionIds: string[]
  correctCount: number
  score: number
  /** Graded questions (without voided). Missing on old results — use getResultTotal(). */
  total?: number
  /** Set when the result was regraded after a question fix. */
  regradedAt?: Timestamp | Date
}
