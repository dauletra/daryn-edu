import { httpsCallable } from 'firebase/functions'
import { functions } from '@/services/firebase'
import type { ClientTestEventType, DeviceType, StudentQuestion } from '@/types'

// ---- startTest / submitTest (used by TestTakingPage) ----

export type StartTestResponse =
  | {
      phase: 'testing'
      resultId: string
      questions: StudentQuestion[]
      /** Present when resuming an in-progress attempt. */
      answers?: { questionId: string; selectedIndex: number }[]
      remainingSeconds: number
      /**
       * Start of this attempt (ms): identifies it for the local answers backup.
       * Absent from functions deployed before it was added.
       */
      startedAtMs?: number
    }
  | { phase: 'finished'; score: number; correctCount: number; total: number }
  | { phase: 'already_completed' }

export interface SubmitTestResponse {
  score: number
  correctCount: number
  total: number
}

const startTestCallable = httpsCallable<{ testId: string; device?: DeviceType }, StartTestResponse>(
  functions,
  'startTest'
)
const submitTestCallable = httpsCallable<
  { resultId: string; answers: { questionId: string; selectedIndex: number }[] },
  SubmitTestResponse
>(functions, 'submitTest')

export async function startTestFn(testId: string, device?: DeviceType): Promise<StartTestResponse> {
  const result = await startTestCallable({ testId, device })
  return result.data
}

export async function submitTestFn(
  resultId: string,
  answers: { questionId: string; selectedIndex: number }[]
): Promise<SubmitTestResponse> {
  const result = await submitTestCallable({ resultId, answers })
  return result.data
}

// ---- Student's own attempts (status + score only; results are not readable by students) ----

export interface MyResult {
  testId: string
  status: 'in_progress' | 'completed'
  score?: number
  correctCount?: number
  total?: number
}

const getMyResultsCallable = httpsCallable<{ testIds: string[] }, MyResult[]>(functions, 'getMyResults')

export async function getMyResultsFn(testIds: string[]): Promise<MyResult[]> {
  if (testIds.length === 0) return []
  const result = await getMyResultsCallable({ testIds })
  return result.data
}

// ---- logTestEvent (anti-cheating audit log) ----

interface LogTestEventResponse {
  logged: number
}

const logTestEventCallable = httpsCallable<
  { resultId: string; events: { type: ClientTestEventType; at: number }[] },
  LogTestEventResponse
>(functions, 'logTestEvent')

export async function logTestEventFn(
  resultId: string,
  events: { type: ClientTestEventType; at: number }[],
): Promise<LogTestEventResponse> {
  const result = await logTestEventCallable({ resultId, events })
  return result.data
}

// ---- cleanupOldResults (admin only) ----

interface CleanupOldResultsResponse {
  dryRun: boolean
  found?: number
  deleted?: number
  total: number
  ids?: string[]
}

const cleanupOldResultsCallable = httpsCallable<
  { dryRun?: boolean },
  CleanupOldResultsResponse
>(functions, 'cleanupOldResults')

export async function cleanupOldResultsFn(dryRun = false): Promise<CleanupOldResultsResponse> {
  const result = await cleanupOldResultsCallable({ dryRun })
  return result.data
}

// ---- Academic year transition (admin only) ----

export type ClassTransitionAction = 'promote' | 'graduate' | 'archive'

export interface PromoteAcademicYearResponse {
  promoted: number
  graduated: number
  archived: number
  studentsMoved: number
  graduates: number
  graduatesDisabled: number
  failedWrites: number
}

const promoteAcademicYearCallable = httpsCallable<
  { fromYear: number; classes: { classId: string; action: ClassTransitionAction; newName?: string }[] },
  PromoteAcademicYearResponse
>(functions, 'promoteAcademicYear', { timeout: 300000 })

export async function promoteAcademicYearFn(
  fromYear: number,
  classes: { classId: string; action: ClassTransitionAction; newName?: string }[]
): Promise<PromoteAcademicYearResponse> {
  const result = await promoteAcademicYearCallable({ fromYear, classes })
  return result.data
}

// ---- Copy tests to another bank (admin only) ----

export interface CopyTestsResponse {
  copied: number
  /** Copies that got the next free variant number because the original one was taken. */
  renumbered: number
  /** IDs of source tests that failed to copy. */
  failed: string[]
}

const copyTestsCallable = httpsCallable<
  { testIds: string[]; targetBankId: string },
  CopyTestsResponse
>(functions, 'copyTests', { timeout: 120000 })

export async function copyTestsFn(testIds: string[], targetBankId: string): Promise<CopyTestsResponse> {
  const result = await copyTestsCallable({ testIds, targetBankId })
  return result.data
}

// ---- Fix a question of a test in use (answer key / void) ----

export type AmendQuestionParams =
  | { testId: string; questionId: string; action: 'setCorrect'; correctIndex: number }
  | { testId: string; questionId: string; action: 'void' | 'restore' }

export interface AmendQuestionResponse {
  /** Completed results regraded. */
  regraded: number
  /** In-progress attempts with this question: graded with the new key on submit. */
  pending: number
  /** Non-voided questions left in the test. */
  activeQuestions: number
}

const amendQuestionCallable = httpsCallable<AmendQuestionParams, AmendQuestionResponse>(
  functions, 'amendQuestion', { timeout: 120000 }
)

export async function amendQuestionFn(params: AmendQuestionParams): Promise<AmendQuestionResponse> {
  const result = await amendQuestionCallable(params)
  return result.data
}

// ---- Open test by link token (no auth) ----

export interface OpenTestResponse {
  test: {
    title: string
    subject: string
    classLevel: number | null
    timeLimit: number | null
    questionCount: number | null
  }
  questions: { id: string; text: string; options: string[]; correctIndex: number }[]
}

const getOpenTestCallable = httpsCallable<{ token: string }, OpenTestResponse>(functions, 'getOpenTest')

export async function getOpenTestFn(token: string): Promise<OpenTestResponse> {
  const result = await getOpenTestCallable({ token })
  return result.data
}

// ---- AI settings (admin only) ----

export interface AiSettings {
  model: string
  defaultModel: string
  /** Masked key (sk-ant-…a1b2); the key itself never reaches the client. */
  keyMask: string
  keySource: 'firestore' | 'secret'
  /** Max topic length for AI question generation. */
  topicMaxLength: number
}

const getAiSettingsCallable = httpsCallable<void, AiSettings>(functions, 'getAiSettings')
const saveAiSettingsCallable = httpsCallable<
  { apiKey?: string; model: string; dryRun?: boolean },
  AiSettings
>(functions, 'saveAiSettings')

export async function getAiSettingsFn(): Promise<AiSettings> {
  const result = await getAiSettingsCallable()
  return result.data
}

/** Validates key + model on the server; saves unless dryRun. Empty apiKey keeps the current key. */
export async function saveAiSettingsFn(params: {
  apiKey?: string
  model: string
  dryRun?: boolean
}): Promise<AiSettings> {
  const result = await saveAiSettingsCallable(params)
  return result.data
}

// ---- AI limits: read by moderators (generator form), changed by the admin ----

export interface AiLimits {
  topicMaxLength: number
}

const getAiLimitsCallable = httpsCallable<void, AiLimits>(functions, 'getAiLimits')
const saveAiLimitsCallable = httpsCallable<AiLimits, AiLimits>(functions, 'saveAiLimits')

export async function getAiLimitsFn(): Promise<AiLimits> {
  const result = await getAiLimitsCallable()
  return result.data
}

export async function saveAiLimitsFn(limits: AiLimits): Promise<AiLimits> {
  const result = await saveAiLimitsCallable(limits)
  return result.data
}
