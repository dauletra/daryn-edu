import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useFullscreen } from '@/hooks/useFullscreen'
import { useTesting } from '@/context/TestingContext'
import { useToast } from '@/context/ToastContext'
import {
  getTest,
  updateResult,
  startTestFn,
  submitTestFn,
  logTestEventFn,
} from '@/services/db'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { MathText } from '@/components/ui/MathText'
import { Calculator } from '@/components/testing/Calculator'
import { PeriodicTable } from '@/components/testing/PeriodicTable'
import { SolubilityTable } from '@/components/testing/SolubilityTable'
import { ActivitySeries } from '@/components/testing/ActivitySeries'
import { TestTimer } from '@/components/testing/TestTimer'
import { ToolDock } from '@/components/testing/ToolDock'
import { DOCK_SIDE_QUERY, TOOLS, type ToolKey } from '@/components/testing/toolsConfig'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { getScoreVariant } from '@/utils/scoreUtils'
import { studentTestTitle } from '@/utils/testTitle'
import { getDeviceType } from '@/hooks/useIsPhone'
import type { ClientTestEventType, StudentQuestion, Test } from '@/types'

type Phase = 'loading' | 'load_error' | 'pre_start' | 'testing' | 'finished'

const SCORE_TEXT_COLORS: Record<ReturnType<typeof getScoreVariant>, string> = {
  success: 'text-green-600',
  info: 'text-blue-600',
  warning: 'text-yellow-600',
  danger: 'text-red-600',
}

/** startTest error codes (HttpsError) → message for the student. */
const START_ERROR_MESSAGES: Record<string, string> = {
  'functions/permission-denied': 'Бұл тест сіздің сыныбыңызға тағайындалмаған',
  'functions/not-found': 'Тест табылмады',
  'functions/failed-precondition': 'Тест әлі дайын емес. Мұғаліміңізге хабарласыңыз',
  // Started another variant of this subject before the class was moved to this one
  'functions/already-exists': 'Сіз бұл пәннің тестін басқа нұсқамен бастағансыз. Мұғаліміңізге хабарласыңыз',
}

function getErrorCode(err: unknown): string {
  return typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : ''
}

function getStartErrorMessage(err: unknown): string {
  return START_ERROR_MESSAGES[getErrorCode(err)] ?? 'Тестті бастау мүмкін болмады. Қайталап көріңіз'
}

/**
 * submitTest errors a retry can't fix: the attempt was reset by the teacher
 * (not-found) or belongs to someone else. Everything else (network, timeouts) is retryable.
 */
const FATAL_SUBMIT_CODES = new Set(['functions/not-found', 'functions/permission-denied'])

/** Throttled auto-save: at most one write per interval (plus flushes when the page is hidden). */
const AUTOSAVE_INTERVAL_MS = 60_000

// Local copy of answers: covers the throttle window of auto-save and offline periods
// when the page is refreshed or closed. Storage may be unavailable (private mode) — ignore errors.
//
// Keyed by attempt (resultId + startedAt): after a teacher resets the attempt the new one
// has other shuffled options, so a local index from the old attempt would pick a different
// answer. Stored as questionId → selected index, so it doesn't depend on question order.
const BACKUP_PREFIX = 'test-answers:'
const answersBackupKey = (resultId: string, startedAtMs: number) =>
  `${BACKUP_PREFIX}${resultId}:${startedAtMs}`

function readAnswersBackup(key: string): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, number> = {}
    for (const [qId, idx] of Object.entries(parsed)) {
      if (typeof idx === 'number' && Number.isInteger(idx) && idx >= 0) out[qId] = idx
    }
    return out
  } catch {
    return {}
  }
}

function writeAnswersBackup(key: string, questions: StudentQuestion[], answers: (number | null)[]) {
  if (!key) return
  const map: Record<string, number> = {}
  questions.forEach((q, i) => {
    const a = answers[i]
    if (a !== null && a !== undefined) map[q.id] = a
  })
  try { localStorage.setItem(key, JSON.stringify(map)) } catch { /* ignore */ }
}

/**
 * Removes local backups of this student's attempts at the test: every startedAt
 * of `${uid}_${testId}`, plus the pre-attempt-key format `test-answers:${uid}:${testId}`.
 */
function clearAnswersBackups(uid: string, testId: string) {
  try {
    const attemptPrefix = `${BACKUP_PREFIX}${uid}_${testId}:`
    const legacyKey = `${BACKUP_PREFIX}${uid}:${testId}`
    const stale: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && (k === legacyKey || k.startsWith(attemptPrefix))) stale.push(k)
    }
    stale.forEach((k) => localStorage.removeItem(k))
  } catch { /* ignore */ }
}

type SaveState = 'idle' | 'saving' | 'saved' | 'failed'

/** navigator.onLine with change events. "Online" may still be a dead Wi-Fi: saves report that. */
function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}


export function TestTakingPage() {
  const { id: testId } = useParams<{ id: string }>()
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const isResume = location.state?.resume === true
  const { isFullscreen, isSupported: fullscreenSupported, enter: enterFullscreen } = useFullscreen()
  const { setIsTestingActive } = useTesting()
  const { showError } = useToast()
  const online = useOnline()
  /** Set when the attempt is known (startTest answered); '' — no local backup. */
  const [backupKey, setBackupKey] = useState('')
  const [saveState, setSaveState] = useState<SaveState>('idle')

  const [phase, setPhase] = useState<Phase>('loading')
  const [test, setTest] = useState<Test | null>(null)
  const [questions, setQuestions] = useState<StudentQuestion[]>([])
  const [resultId, setResultId] = useState<string>('')
  const [answers, setAnswers] = useState<(number | null)[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false)
  const [score, setScore] = useState<{ correct: number; total: number; percent: number } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  /** retry: network-type failure, can resend; fatal: attempt is gone, only way out is back to the list. */
  const [submitError, setSubmitError] = useState<'retry' | 'fatal' | null>(null)
  const [timeExpired, setTimeExpired] = useState(false)
  const [showFullscreenWarning, setShowFullscreenWarning] = useState(false)
  const [showTabWarning, setShowTabWarning] = useState(false)
  const [tabSwitchCount, setTabSwitchCount] = useState(0)
  /** Открытая вкладка панели инструментов; null — панель закрыта. */
  const [activeTool, setActiveTool] = useState<ToolKey | null>(null)
  const toggleTool = useCallback((key: ToolKey) => setActiveTool((a) => (a === key ? null : key)), [])
  const closeTools = useCallback(() => setActiveTool(null), [])
  const renderTool = useCallback((key: ToolKey, visible: boolean) => {
    switch (key) {
      case 'calc': return <Calculator active={visible} />
      case 'table': return <PeriodicTable />
      case 'solubility': return <SolubilityTable />
      case 'activity': return <ActivitySeries />
    }
  }, [])
  const dockSide = useMediaQuery(DOCK_SIDE_QUERY)
  const [timerDeadline, setTimerDeadline] = useState<number | null>(null)
  // < sm: сетка номеров вопросов свёрнута, чтобы вопрос был виден без прокрутки
  const [navOpen, setNavOpen] = useState(false)

  const [durationMs, setDurationMs] = useState<number | null>(null)

  const answersRef = useRef<(number | null)[]>([])
  const submittedRef = useRef(false)
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout>>(null)
  const lastSavedRef = useRef<string>('')
  const savingHashRef = useRef<string>('')
  const wasFullscreenRef = useRef(false)
  const wasHiddenRef = useRef(false)
  const testStartTimeRef = useRef<number>(0)
  // Долгое нажатие пальцем вызывает contextmenu — это не попытка списать
  const lastPointerTypeRef = useRef<string>('mouse')

  // --- Anti-cheating event audit log ---
  const resultIdRef = useRef('')
  const eventQueueRef = useRef<{ type: ClientTestEventType; at: number }[]>([])
  const flushTimerRef = useRef<ReturnType<typeof setTimeout>>(null)
  const lastEventAtRef = useRef<Map<ClientTestEventType, number>>(new Map())

  useEffect(() => {
    resultIdRef.current = resultId
  }, [resultId])

  const flushEvents = useCallback(async () => {
    if (!resultIdRef.current || eventQueueRef.current.length === 0) return
    const batch = eventQueueRef.current
    eventQueueRef.current = []
    try {
      await logTestEventFn(resultIdRef.current, batch)
    } catch {
      // Silent fail — re-queueing risks infinite loops on persistent errors
    }
  }, [])

  /** Dedupes rapid same-type events (e.g. blur fires twice on Alt+Tab),
   *  then flushes the queue 3s later. Cost: roughly one write per 3s of activity. */
  const logEvent = useCallback((type: ClientTestEventType) => {
    const now = Date.now()
    const lastTime = lastEventAtRef.current.get(type) ?? 0
    if (now - lastTime < 3000) return
    lastEventAtRef.current.set(type, now)

    eventQueueRef.current.push({ type, at: now })
    if (flushTimerRef.current) clearTimeout(flushTimerRef.current)
    flushTimerRef.current = setTimeout(() => { flushEvents() }, 3000)
  }, [flushEvents])

  // --- Auto-save: throttled (one write per AUTOSAVE_INTERVAL_MS) + flush when the page is hidden ---
  // Each write costs a Firestore write plus a rules read, so we don't write on every pick.
  // Picks in between are covered by the localStorage backup on this device.

  const saveNow = useCallback(async () => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
      saveTimeoutRef.current = null
    }
    if (submittedRef.current || !resultId || !questions.length) return
    const current = answersRef.current
    const hash = JSON.stringify(current)
    // Already saved, or the same state is being saved right now (hidden + pagehide fire together)
    if (hash === lastSavedRef.current || hash === savingHashRef.current) return
    savingHashRef.current = hash
    setSaveState('saving')
    const answerDocs = questions.map((q, i) => ({
      questionId: q.id,
      selectedIndex: current[i] ?? -1,
    }))
    try {
      await updateResult(resultId, { answers: answerDocs })
      // Marked saved only on success, so a failed save is retried on the next flush
      lastSavedRef.current = hash
      if (!submittedRef.current) setSaveState('saved')
    } catch {
      // Offline etc.: the local backup still has the answers; retried when back
      // online, on the next pick, when the page is hidden, and by submit itself
      if (!submittedRef.current) setSaveState('failed')
    } finally {
      if (savingHashRef.current === hash) savingHashRef.current = ''
    }
  }, [resultId, questions])

  const scheduleSave = useCallback(() => {
    // A pending save will pick up the latest answers from answersRef
    if (saveTimeoutRef.current) return
    saveTimeoutRef.current = setTimeout(() => {
      saveTimeoutRef.current = null
      void saveNow()
    }, AUTOSAVE_INTERVAL_MS)
  }, [saveNow])

  const playBeep = useCallback(() => {
    try {
      const ctx = new AudioContext()
      const osc1 = ctx.createOscillator()
      const gain1 = ctx.createGain()
      osc1.type = 'sine'
      osc1.frequency.setValueAtTime(880, ctx.currentTime)
      gain1.gain.setValueAtTime(0.4, ctx.currentTime)
      gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15)
      osc1.connect(gain1); gain1.connect(ctx.destination)
      osc1.start(ctx.currentTime); osc1.stop(ctx.currentTime + 0.15)
      const osc2 = ctx.createOscillator()
      const gain2 = ctx.createGain()
      osc2.type = 'sine'
      osc2.frequency.setValueAtTime(660, ctx.currentTime + 0.25)
      gain2.gain.setValueAtTime(0.4, ctx.currentTime + 0.25)
      gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55)
      osc2.connect(gain2); gain2.connect(ctx.destination)
      osc2.start(ctx.currentTime + 0.25); osc2.stop(ctx.currentTime + 0.55)
      osc2.addEventListener('ended', () => ctx.close())
    } catch { /* silent fail */ }
  }, [])

  const handleReturnToFullscreen = useCallback(() => {
    setShowFullscreenWarning(false)
    enterFullscreen()
  }, [enterFullscreen])

  // Flush unsaved answers when the page is hidden (app switch on a tablet, tab close)
  // or unloaded. Best-effort: the write may not finish on close; the local backup covers that.
  useEffect(() => {
    if (phase !== 'testing') return
    const flush = () => { void saveNow() }
    const onVisChange = () => { if (document.hidden) flush() }
    document.addEventListener('visibilitychange', onVisChange)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onVisChange)
      window.removeEventListener('pagehide', flush)
    }
  }, [phase, saveNow])

  // Back online: send what was picked offline right away
  useEffect(() => {
    if (phase === 'testing' && online) void saveNow()
  }, [online, phase, saveNow])

  // Cleanup save timeout
  useEffect(() => {
    return () => { if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current) }
  }, [])

  // Block sidebar navigation only during active testing
  useEffect(() => {
    setIsTestingActive(phase === 'testing')
    return () => setIsTestingActive(false)
  }, [phase, setIsTestingActive])

  // Fullscreen exit detection during test
  useEffect(() => {
    if (phase !== 'testing') return
    if (isFullscreen) {
      wasFullscreenRef.current = true
      setShowFullscreenWarning(false)
      return
    }
    if (wasFullscreenRef.current) {
      playBeep()
      setShowFullscreenWarning(true)
      logEvent('fullscreen_exit')
    }
  }, [isFullscreen, phase, playBeep, logEvent])

  // Tab visibility + window blur tracking (catches Alt+Tab, minimize, etc.)
  useEffect(() => {
    if (phase !== 'testing') return
    const onVisChange = () => {
      if (document.hidden) {
        wasHiddenRef.current = true
        logEvent('tab_hidden')
      } else if (wasHiddenRef.current) {
        wasHiddenRef.current = false
        setShowTabWarning(true)
        setTabSwitchCount((c) => c + 1)
        playBeep()
      }
    }
    const onBlur = () => {
      // visibilitychange covers most cases; blur catches focus loss without tab switch
      if (!document.hidden) logEvent('window_blur')
    }
    document.addEventListener('visibilitychange', onVisChange)
    window.addEventListener('blur', onBlur)
    return () => {
      document.removeEventListener('visibilitychange', onVisChange)
      window.removeEventListener('blur', onBlur)
    }
  }, [phase, logEvent, playBeep])

  // Block back/forward navigation during test
  useEffect(() => {
    if (phase !== 'testing') return
    history.pushState(null, '', window.location.href)
    const onPop = () => {
      history.pushState(null, '', window.location.href)
      logEvent('back_attempt')
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [phase, logEvent])

  // Block devtools/print/save shortcuts
  useEffect(() => {
    if (phase !== 'testing') return
    const onKeyDown = (e: KeyboardEvent) => {
      // F12
      if (e.key === 'F12') {
        e.preventDefault()
        logEvent('devtools_shortcut')
        return
      }
      const k = e.key.toLowerCase()
      // Ctrl+Shift+I / J / C (devtools)
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === 'i' || k === 'j' || k === 'c')) {
        e.preventDefault()
        logEvent('devtools_shortcut')
        return
      }
      // Ctrl+U (view source)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && k === 'u') {
        e.preventDefault()
        logEvent('devtools_shortcut')
        return
      }
      // Ctrl+P (print) / Ctrl+S (save)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (k === 'p' || k === 's')) {
        e.preventDefault()
        logEvent('print_attempt')
        return
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, logEvent])

  // Flush pending events on unmount
  useEffect(() => {
    return () => {
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current)
      flushEvents()
    }
  }, [flushEvents])

  const handleDismissTabWarning = useCallback(() => {
    setShowTabWarning(false)
  }, [])

  // --- Submit test via Cloud Function ---

  const uid = user?.uid

  const handleSubmit = useCallback(async (fromTimer = false) => {
    if (submittedRef.current || !questions.length || !resultId) return
    submittedRef.current = true
    setConfirmSubmitOpen(false)
    setSubmitting(true)
    setSubmitError(null)
    if (fromTimer) setTimeExpired(true)

    // Flush any pending audit events before submitting (best-effort)
    if (flushTimerRef.current) clearTimeout(flushTimerRef.current)
    await flushEvents()

    const answerPayload = questions.map((q, i) => ({
      questionId: q.id,
      selectedIndex: answersRef.current[i] ?? -1,
    }))

    try {
      const result = await submitTestFn(resultId, answerPayload)
      if (uid && testId) clearAnswersBackups(uid, testId)
      setScore({ correct: result.correctCount, total: result.total, percent: result.score })
      if (testStartTimeRef.current) setDurationMs(Date.now() - testStartTimeRef.current)
      setPhase('finished')
    } catch (err) {
      if (FATAL_SUBMIT_CODES.has(getErrorCode(err))) {
        // The attempt no longer exists: its local copy is of no use
        if (uid && testId) clearAnswersBackups(uid, testId)
        setSubmitError('fatal')
      } else {
        submittedRef.current = false
        setSubmitError('retry')
      }
    } finally {
      setSubmitting(false)
    }
  }, [questions, resultId, flushEvents, uid, testId])

  const handleTimerExpire = useCallback(() => {
    handleSubmit(true)
  }, [handleSubmit])


  // --- Init: load test via Cloud Function ---

  useEffect(() => {
    if (!testId || !uid) return
    let cancelled = false

    async function init() {
      // Fetch test metadata for pre_start screen
      try {
        const testData = await getTest(testId!)
        if (cancelled) return
        if (!testData) {
          setPhase('load_error')
          return
        }
        setTest(testData)
        setPhase('pre_start')
      } catch {
        if (!cancelled) setPhase('load_error')
      }
    }

    init()
    return () => { cancelled = true }
  }, [testId, uid])

  // --- Start or resume test via Cloud Function ---

  const handleStartTest = async () => {
    if (!testId) return
    if (!document.fullscreenElement) {
      enterFullscreen()
    }
    setPhase('loading')

    try {
      const result = await startTestFn(testId, getDeviceType())

      if (result.phase === 'already_completed') {
        if (uid) clearAnswersBackups(uid, testId)
        navigate('/student/tests', { replace: true })
        return
      }

      if (result.phase === 'finished') {
        if (uid) clearAnswersBackups(uid, testId)
        setScore({
          correct: result.correctCount,
          total: result.total,
          percent: result.score,
        })
        setPhase('finished')
        return
      }

      // phase === 'testing'
      setResultId(result.resultId)
      setQuestions(result.questions)

      // Without startedAtMs (functions older than the client) the attempt can't be
      // told apart from a reset one: no local backup rather than a wrong merge
      const key = result.startedAtMs ? answersBackupKey(result.resultId, result.startedAtMs) : ''
      if (uid) {
        // Backups of earlier (reset) attempts of this test are useless now
        try {
          const keep = key ? localStorage.getItem(key) : null
          clearAnswersBackups(uid, testId)
          if (key && keep !== null) localStorage.setItem(key, keep)
        } catch { /* storage unavailable */ }
      }
      setBackupKey(key)

      // Restore answers if resuming: server copy, then newer local picks on top
      const serverAnswers = result.answers ?? []
      const restored: (number | null)[] = result.questions.map((q) => {
        const existing = serverAnswers.find((a) => a.questionId === q.id)
        return existing && existing.selectedIndex >= 0 ? existing.selectedIndex : null
      })
      const backup = key ? readAnswersBackup(key) : {}
      const merged: (number | null)[] = result.questions.map((q, i) => {
        const local = backup[q.id]
        return local !== undefined && local < q.options.length ? local : restored[i]
      })
      setAnswers(merged)
      answersRef.current = merged
      lastSavedRef.current = JSON.stringify(merged)
      if (merged.some((a, i) => a !== restored[i])) {
        const answerDocs = result.questions.map((q, i) => ({
          questionId: q.id,
          selectedIndex: merged[i] ?? -1,
        }))
        updateResult(result.resultId, { answers: answerDocs }).catch(() => {
          // Not saved yet: the next flush must send it
          lastSavedRef.current = ''
        })
      }

      testStartTimeRef.current = Date.now()
      setTimerDeadline(Date.now() + result.remainingSeconds * 1000)
      setPhase('testing')
    } catch (err) {
      showError(getStartErrorMessage(err))
      setPhase('pre_start')
    }
  }

  const selectAnswer = (optionIndex: number) => {
    const newAnswers = [...answers]
    newAnswers[currentIndex] = optionIndex
    setAnswers(newAnswers)
    answersRef.current = newAnswers
    writeAnswersBackup(backupKey, questions, newAnswers)
    scheduleSave()
  }

  const unansweredCount = answers.filter((a) => a === null).length

  // --- RENDER ---

  if (phase === 'loading') return <LoadingSpinner />

  if (phase === 'load_error') {
    return (
      <div className="max-w-md mx-auto mt-12">
        <div className="bg-white rounded-xl shadow-sm p-6 text-center">
          <p className="text-red-600 font-medium mb-4">Тестті жүктеу мүмкін болмады</p>
          <Button onClick={() => navigate('/student/tests')}>Тесттерге оралу</Button>
        </div>
      </div>
    )
  }

  if (phase === 'pre_start' && test) {
    return (
      <div className="max-w-md mx-auto mt-12">
        <div className="bg-white rounded-xl shadow-sm p-6 text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{studentTestTitle(test.title)}</h1>
          <p className="text-gray-500 mb-4">{test.subject}</p>
          <div className="flex justify-center gap-6 text-sm text-gray-600 mb-6">
            <div>
              <div className="font-bold text-lg text-gray-900">{test.questionCount}</div>
              <div>сұрақ</div>
            </div>
            <div>
              <div className="font-bold text-lg text-gray-900">{test.timeLimit}</div>
              <div>минут</div>
            </div>
          </div>
          <p className="text-xs text-gray-400 mb-4">
            Тест толық экран режимінде өтеді. Басталғаннан кейін таймерді тоқтатуға болмайды.
          </p>
          <Button onClick={handleStartTest} className="w-full">
            {isResume ? 'Тестті жалғастыру' : 'Тестті бастау'}
          </Button>
        </div>
      </div>
    )
  }

  if (phase === 'finished' && score) {
    const colorClass = SCORE_TEXT_COLORS[getScoreVariant(score.percent)]

    return (
      <div className="max-w-md mx-auto mt-12">
        <div className="bg-white rounded-xl shadow-sm p-6 text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">Тест аяқталды</h1>
          <div className={`text-5xl font-bold ${colorClass} mb-2`}>{score.percent}%</div>
          <p className="text-gray-600 text-lg">
            {score.correct} / {score.total}
          </p>
          {durationMs !== null && (
            <p className="text-gray-400 text-sm mt-1">
              {Math.floor(durationMs / 60000)} мин {Math.floor((durationMs % 60000) / 1000)} с
            </p>
          )}
          <Button
            className="mt-6"
            onClick={() => navigate('/student/tests')}
          >
            Тесттерге оралу
          </Button>
        </div>
      </div>
    )
  }

  if (phase === 'testing' && questions.length > 0) {
    const currentQuestion = questions[currentIndex]
    const answeredCount = questions.length - unansweredCount

    const enabledTools = ([
      ['calc', test?.allowCalculator],
      ['table', test?.allowPeriodicTable],
      ['solubility', test?.allowSolubilityTable],
      ['activity', test?.allowActivitySeries],
    ] as const).filter(([, on]) => on).map(([key]) => key)

    return (
      // Весь экран (AppShell в focusMode): вопрос + панель инструментов справа или снизу
      <div
        className={`flex-1 min-h-0 flex ${dockSide ? 'flex-row' : 'flex-col'} bg-gray-50 [-webkit-touch-callout:none]`}
        onPointerDown={(e) => { lastPointerTypeRef.current = e.pointerType }}
        onCopy={(e) => { e.preventDefault(); logEvent('copy_attempt') }}
        onCut={(e) => { e.preventDefault(); logEvent('copy_attempt') }}
        onPaste={(e) => { e.preventDefault(); logEvent('paste_attempt') }}
        onContextMenu={(e) => {
          e.preventDefault()
          if (lastPointerTypeRef.current !== 'touch') logEvent('context_menu')
        }}
        onDragStart={(e) => { e.preventDefault() }}
      >
        {/* Вопрос: прокручивается сам, шапка и навигация закреплены внутри */}
        <div className="flex-1 min-w-0 min-h-0 overflow-auto flex flex-col">
          {/* Fullscreen warning (там, где браузер вообще умеет полноэкранный режим) */}
          {fullscreenSupported && !isFullscreen && !showFullscreenWarning && (
            <div className="bg-yellow-50 border-b border-yellow-200 px-4 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="text-sm text-yellow-700">
                Тестті толық экран режимінде өткен дұрыс
              </span>
              <button
                onClick={enterFullscreen}
                className="py-1 text-sm text-yellow-700 font-medium hover:text-yellow-900 cursor-pointer"
              >
                Толық экран режиміне оралу
              </button>
            </div>
          )}

          {/* Header with timer — закреплён, таймер всегда виден */}
          <div className="@container sticky top-0 z-20 bg-white border-b border-gray-200 px-3 sm:px-6 py-2 sm:py-3 flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setNavOpen((v) => !v)}
              aria-expanded={navOpen}
              className="sm:hidden flex items-center gap-1 rounded-lg px-2 py-2 text-sm text-gray-700 hover:bg-gray-100 cursor-pointer"
            >
              <span className="font-medium">{currentIndex + 1} / {questions.length}</span>
              <span className="text-gray-400 text-xs" aria-hidden="true">{navOpen ? '▲' : '▼'}</span>
            </button>
            <div className="hidden sm:block text-sm text-gray-600 shrink-0">
              Сұрақ {currentIndex + 1} / {questions.length}
              <span className="ml-2 text-gray-400">· жауап: {answeredCount}</span>
            </div>

            <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2">
              {enabledTools.map((key) => {
                const { label, title, Icon } = TOOLS[key]
                const on = activeTool === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleTool(key)}
                    aria-pressed={on}
                    aria-controls={`tool-panel-${key}`}
                    aria-label={title}
                    title={title}
                    className={`shrink-0 flex items-center justify-center gap-1.5 min-w-10 h-10 px-2 @min-[560px]:px-3 text-sm rounded-lg border cursor-pointer transition-colors ${
                      on ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    <Icon className="size-5 shrink-0" />
                    <span className={`hidden ${enabledTools.length > 2 ? '@min-[820px]:inline' : '@min-[560px]:inline'}`}>{label}</span>
                  </button>
                )
              })}
            </div>

            <SaveStatus online={online} state={saveState} />

            <TestTimer deadlineMs={timerDeadline} onExpire={handleTimerExpire} />
          </div>

          {!online && (
            <div role="alert" className="bg-red-50 border-b border-red-200 px-4 py-2 text-sm text-red-700">
              <strong>Интернет жоқ.</strong> Жауаптарыңыз осы құрылғыда сақталады және байланыс қалпына келгенде
              жіберіледі. Уақыт біткенге дейін интернетке қосылыңыз: уақыт біткеннен кейін жіберілмеген жауаптар
              есептелмейді.
            </div>
          )}

          <div className="w-full max-w-3xl mx-auto flex-1 px-3 sm:px-6 pt-4 sm:pt-6">
            {/* Question grid: на узких экранах раскрывается кнопкой в шапке */}
            <div className={`${navOpen ? 'flex' : 'hidden'} sm:flex flex-wrap gap-1.5 mb-4 sm:mb-6`}>
              {questions.map((_, i) => (
                <button
                  key={i}
                  onClick={() => { setCurrentIndex(i); setNavOpen(false) }}
                  aria-label={`${i + 1}-сұрақ`}
                  aria-current={i === currentIndex ? 'step' : undefined}
                  className={`size-9 pointer-coarse:size-11 text-xs pointer-coarse:text-sm rounded-md font-medium cursor-pointer ${
                    i === currentIndex
                      ? 'bg-blue-600 text-white'
                      : answers[i] !== null
                      ? 'bg-green-100 text-green-700'
                      : 'bg-gray-100 text-gray-500'
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>

            {/* Question */}
            <div className="bg-white rounded-xl shadow-sm p-4 sm:p-6 mb-4 sm:mb-6 select-none">
              <div className="text-base sm:text-lg text-gray-900 mb-4 sm:mb-6"><MathText text={currentQuestion.text} /></div>
              <div className="flex flex-col gap-2.5 sm:gap-3">
                {currentQuestion.options.map((option, i) => (
                  <button
                    key={i}
                    onClick={() => selectAnswer(i)}
                    disabled={submitting || submitError !== null}
                    aria-pressed={answers[currentIndex] === i}
                    className={`flex items-start text-left px-4 py-3 pointer-coarse:py-3.5 rounded-lg border-2 transition-colors cursor-pointer ${
                      answers[currentIndex] === i
                        ? 'border-blue-500 bg-blue-50 text-blue-900'
                        : 'border-gray-200 hover:border-gray-300 active:bg-gray-50 text-gray-700'
                    } ${submitting || submitError ? 'opacity-50 pointer-events-none' : ''}`}
                  >
                    <span className="font-medium mr-2 shrink-0">{String.fromCharCode(65 + i)}.</span>
                    <span className="min-w-0"><MathText text={option} /></span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Navigation — закреплена снизу, под большой палец на планшете */}
          <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur border-t border-gray-200">
            <div className="max-w-3xl mx-auto px-3 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                disabled={currentIndex === 0 || submitting || submitError !== null}
                className="justify-self-start"
              >
                ← Артқа
              </Button>
              <Button
                variant="danger"
                onClick={() => setConfirmSubmitOpen(true)}
                disabled={submitting || submitError !== null}
              >
                <span className="sm:hidden">Аяқтау</span>
                <span className="hidden sm:inline">Тестті аяқтау</span>
              </Button>
              <Button
                variant="secondary"
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                disabled={currentIndex === questions.length - 1 || submitting || submitError !== null}
                className="justify-self-end"
              >
                Алға →
              </Button>
            </div>
          </div>
        </div>

        {enabledTools.length > 0 && (
          <ToolDock
            tools={enabledTools}
            active={activeTool}
            side={dockSide}
            onSelect={setActiveTool}
            onClose={closeTools}
            renderTool={renderTool}
          />
        )}

        {/* Confirm submit modal */}
        <Modal
          isOpen={confirmSubmitOpen}
          onClose={() => setConfirmSubmitOpen(false)}
          title="Тестті аяқтау керек пе?"
        >
          <div className="mb-4">
            {unansweredCount > 0 ? (
              <p className="text-sm text-red-600">
                Жауапсыз: {unansweredCount} / {questions.length} сұрақ
              </p>
            ) : (
              <p className="text-sm text-green-600">
                Барлық {questions.length} сұраққа жауап бердіңіз
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmSubmitOpen(false)}>
              Оралу
            </Button>
            <Button variant="danger" onClick={() => handleSubmit()}>
              Аяқтау
            </Button>
          </div>
        </Modal>

        {/* Submitting overlay */}
        {submitting && (
          <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
            <div className="bg-white rounded-xl p-6 text-center shadow-lg max-w-sm mx-4">
              <LoadingSpinner />
              <p className="mt-3 text-gray-700 font-medium">
                {timeExpired ? 'Уақыт бітті! Нәтижелер жіберілуде...' : 'Нәтижелер жіберілуде...'}
              </p>
            </div>
          </div>
        )}

        {/* Submit error with retry */}
        {submitError === 'retry' && !submitting && (
          <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
            <div role="alertdialog" aria-labelledby="submit-error-title" className="bg-white rounded-xl p-6 text-center shadow-lg max-w-sm mx-4">
              <p id="submit-error-title" className="text-red-600 font-medium mb-2">Нәтижелерді жіберу мүмкін болмады</p>
              <p className="text-sm text-gray-500 mb-4">Интернет қосылымын тексеріңіз</p>
              <Button onClick={() => handleSubmit(timeExpired)}>
                Қайта көру
              </Button>
            </div>
          </div>
        )}

        {/* Attempt no longer exists (reset by the teacher): retrying can't help */}
        {submitError === 'fatal' && (
          <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
            <div role="alertdialog" aria-labelledby="submit-fatal-title" className="bg-white rounded-xl p-6 text-center shadow-lg max-w-sm mx-4">
              <p id="submit-fatal-title" className="text-red-600 font-medium mb-2">Бұл тест әрекеті табылмады</p>
              <p className="text-sm text-gray-500 mb-4">
                Мұғалім нәтижені қайта орнатқан болуы мүмкін. Мұғаліміңізге хабарласыңыз.
              </p>
              <Button onClick={() => navigate('/student/tests', { replace: true })}>
                Тесттерге оралу
              </Button>
            </div>
          </div>
        )}

        {/* Fullscreen exit warning overlay */}
        {showFullscreenWarning && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
            <div className="animate-pulse bg-red-600 absolute inset-0 opacity-10 pointer-events-none" />
            <div className="relative bg-white rounded-2xl shadow-2xl max-w-sm w-full mx-4 p-8 text-center border-4 border-red-500">
              <div className="animate-bounce text-5xl mb-4 select-none">⚠️</div>
              <h2 className="text-xl font-bold text-red-700 mb-2">
                Толық экран режимінен шықтыңыз!
              </h2>
              <p className="text-sm text-gray-600 mb-6">
                Тест кезінде толық экран режимінде болу керек. Оралыңыз.
              </p>
              <button
                onClick={handleReturnToFullscreen}
                className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold py-3 px-6 rounded-xl text-base transition-colors cursor-pointer animate-pulse"
              >
                Толық экран режиміне оралу
              </button>
            </div>
          </div>
        )}

        {/* Tab switch warning overlay — shown when student returns from another tab/window */}
        {showTabWarning && !showFullscreenWarning && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
            <div className="animate-pulse bg-orange-500 absolute inset-0 opacity-10 pointer-events-none" />
            <div className="relative bg-white rounded-2xl shadow-2xl max-w-sm w-full mx-4 p-8 text-center border-4 border-orange-500">
              <div className="animate-bounce text-5xl mb-4 select-none">⚠️</div>
              <h2 className="text-xl font-bold text-orange-700 mb-2">
                Бетті ауыстырғаныңыз тіркелді
              </h2>
              <p className="text-sm text-gray-600 mb-2">
                Тест кезінде басқа бетке немесе бағдарламаға ауыспаңыз. Бұл әрекет мұғалімге көрсетіледі.
              </p>
              <p className="text-xs text-gray-500 mb-6">
                Ауысу саны: <span className="font-bold text-orange-700">{tabSwitchCount}</span>
              </p>
              <button
                onClick={handleDismissTabWarning}
                className="w-full bg-orange-600 hover:bg-orange-700 text-white font-semibold py-3 px-6 rounded-xl text-base transition-colors cursor-pointer"
              >
                Түсіндім, тестке оралу
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  // Not a reachable state normally (startTest refuses a test without questions),
  // but a blank page would leave the student stuck in fullscreen
  return (
    <div className="max-w-md mx-auto mt-12">
      <div className="bg-white rounded-xl shadow-sm p-6 text-center">
        <p className="text-red-600 font-medium mb-2">Тестте сұрақтар жоқ</p>
        <p className="text-sm text-gray-500 mb-4">Мұғаліміңізге хабарласыңыз.</p>
        <Button onClick={() => navigate('/student/tests', { replace: true })}>Тесттерге оралу</Button>
      </div>
    </div>
  )
}

/** Auto-save state in the test header. Quiet when all is well, loud when answers are at risk. */
function SaveStatus({ online, state }: { online: boolean; state: SaveState }) {
  if (!online) {
    return (
      <span className="shrink-0 rounded-md bg-red-100 px-2 py-1 text-xs font-medium text-red-700">
        Желі жоқ
      </span>
    )
  }
  if (state === 'failed') {
    return (
      <span className="shrink-0 rounded-md bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800">
        Сақталмады
      </span>
    )
  }
  if (state === 'idle') return null
  return (
    <span role="status" className="hidden sm:inline shrink-0 text-xs text-gray-400">
      {state === 'saving' ? 'Сақталуда…' : 'Сақталды'}
    </span>
  )
}
