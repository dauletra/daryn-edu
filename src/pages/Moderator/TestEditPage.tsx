import { useState, useCallback } from 'react'
import { useParams } from 'react-router-dom'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import {
  getTest,
  getQuestions,
  addQuestion,
  updateQuestion,
  deleteQuestion,
  updateTest,
  getActiveResultsForTest,
  getSubjects,
  amendQuestionFn,
  getClasses,
  setTestPublished,
} from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Badge } from '@/components/ui/Badge'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { ActionMenu } from '@/components/ui/ActionMenu'
import { QuestionForm } from './QuestionForm'
import { AIQuestionGenerator } from './AIQuestionGenerator'
import { AssignTestModal } from './AssignTestModal'
import { classNamesUsing } from '@/utils/variants'
import { MathText } from '@/components/ui/MathText'
import { generateTestTitle, formatBankTitle, isBankOpen } from '@/utils/testTitle'
import { useAuth } from '@/hooks/useAuth'
import { useBank } from '@/context/BankContext'
import { parsePositiveInt } from '@/utils/validation'
import type { ClassLevel, Question } from '@/types'
import { LANGUAGES } from '@/types'

const CLASS_LEVELS: ClassLevel[] = [7, 8, 9, 10, 11]

interface TestEditPageProps {
  backTo?: string
  backLabel?: string
  /** Admin: «назад» ведёт в банк этого теста — туда, откуда тест открыли. */
  backToBank?: boolean
}

export function TestEditPage({ backTo = '/moderator/tests', backLabel = 'Тесттерге оралу', backToBank }: TestEditPageProps = {}) {
  const { id: testId } = useParams<{ id: string }>()
  const { showSuccess, showError } = useToast()
  const { user } = useAuth()
  const { banks, loading: loadingBanks } = useBank()

  const { data: test, loading: loadingTest, refetch: refetchTest } = useFirestoreQuery(
    () => getTest(testId!),
    [testId]
  )
  const { data: questions, loading: loadingQuestions, refetch: refetchQuestions } = useFirestoreQuery(
    () => getQuestions(testId!),
    [testId]
  )
  const { data: subjects } = useFirestoreQuery(() => getSubjects())
  // Классы — для панели публикации: сколько классов получили тест и окно назначения
  const { data: classes, refetch: refetchClasses } = useFirestoreQuery(() => getClasses())

  // Publishing from the editor, then assigning to classes right away
  const [publishing, setPublishing] = useState(false)
  const [assignOpen, setAssignOpen] = useState<'afterPublish' | 'manual' | null>(null)

  const [showAddForm, setShowAddForm] = useState(false)
  const [showAIGenerator, setShowAIGenerator] = useState(false)
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null)
  const [editMetaOpen, setEditMetaOpen] = useState(false)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)

  // Fixing a question of a test in use: answer key / void / restore (regrades results on the server)
  const [amendTarget, setAmendTarget] = useState<{ question: Question; action: 'setCorrect' | 'void' | 'restore' } | null>(null)
  const [amendCorrectIndex, setAmendCorrectIndex] = useState(0)
  const [amending, setAmending] = useState(false)

  // Meta edit fields
  const [editSubjectId, setEditSubjectId] = useState('')
  const [editClassLevel, setEditClassLevel] = useState<ClassLevel>(10)
  const [editLanguage, setEditLanguage] = useState('')
  const [editVariantNumber, setEditVariantNumber] = useState('')
  const [editTimeLimit, setEditTimeLimit] = useState('')
  const [editQuestionCount, setEditQuestionCount] = useState('')
  const [editAllowCalculator, setEditAllowCalculator] = useState(false)
  const [editAllowPeriodicTable, setEditAllowPeriodicTable] = useState(false)
  const [editAllowSolubilityTable, setEditAllowSolubilityTable] = useState(false)
  const [editAllowActivitySeries, setEditAllowActivitySeries] = useState(false)
  const [metaErrors, setMetaErrors] = useState<Partial<Record<'subject' | 'variantNumber' | 'timeLimit' | 'questionCount', string>>>({})
  const [savingMeta, setSavingMeta] = useState(false)

  const openEditMeta = useCallback(() => {
    if (!test) return
    setEditSubjectId(test.subjectId || '')
    setEditClassLevel(test.classLevel || 10)
    setEditLanguage(test.language || '')
    setEditVariantNumber(String(test.variantNumber || 1))
    setEditTimeLimit(String(test.timeLimit))
    setEditQuestionCount(String(test.questionCount))
    setEditAllowCalculator(test.allowCalculator ?? false)
    setEditAllowPeriodicTable(test.allowPeriodicTable ?? false)
    setEditAllowSolubilityTable(test.allowSolubilityTable ?? false)
    setEditAllowActivitySeries(test.allowActivitySeries ?? false)
    setMetaErrors({})
    setEditMetaOpen(true)
  }, [test])

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!testId || savingMeta) return

    // Empty input → Number('') = 0 would silently break the test (0 minutes / 0 questions)
    const variantNumber = parsePositiveInt(editVariantNumber)
    const timeLimit = parsePositiveInt(editTimeLimit)
    const questionCount = parsePositiveInt(editQuestionCount)
    const activeQuestions = questions?.filter((q) => !q.voided).length ?? 0
    const errors: typeof metaErrors = {}
    if (!editSubjectId) errors.subject = 'Пәнді таңдаңыз'
    if (variantNumber === null) errors.variantNumber = 'Нұсқа нөмірін көрсетіңіз'
    if (timeLimit === null) errors.timeLimit = 'Уақытты көрсетіңіз'
    if (questionCount === null) {
      errors.questionCount = 'Санды көрсетіңіз'
    } else if (test?.published && questionCount > activeQuestions) {
      // A published test must stay startable for students
      errors.questionCount = `Тест жарияланған: банкте тек ${activeQuestions} сұрақ бар`
    }
    setMetaErrors(errors)
    if (variantNumber === null || timeLimit === null || questionCount === null || Object.keys(errors).length > 0) return

    const selectedSubject = subjects?.find((s) => s.id === editSubjectId)
    const subjectName = selectedSubject?.name || test?.subject || ''
    const title = generateTestTitle({
      subject: subjectName,
      classLevel: editClassLevel,
      variantNumber,
    })
    setSavingMeta(true)
    try {
      await updateTest(testId, {
        subjectId: editSubjectId,
        subject: subjectName,
        classLevel: editClassLevel,
        language: editLanguage.trim(),
        variantNumber,
        timeLimit,
        questionCount,
        allowCalculator: editAllowCalculator,
        allowPeriodicTable: editAllowPeriodicTable,
        allowSolubilityTable: editAllowSolubilityTable,
        allowActivitySeries: editAllowActivitySeries,
        title,
      })
      showSuccess('Тест жаңартылды')
      setEditMetaOpen(false)
      refetchTest()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    } finally {
      setSavingMeta(false)
    }
  }

  const handleAddQuestion = async (data: { text: string; options: string[]; correctIndex: number }) => {
    if (!testId) return
    await addQuestion(testId, data)
    showSuccess('Сұрақ қосылды')
    setShowAddForm(false)
    refetchQuestions()
  }

  const handleUpdateQuestion = async (
    questionId: string,
    data: { text: string; options: string[]; correctIndex: number }
  ) => {
    if (!testId) return
    // Test in use: rules accept only the wording (options/key are frozen)
    await updateQuestion(testId, questionId, test?.inUse ? { text: data.text } : data)
    showSuccess('Сұрақ жаңартылды')
    setEditingQuestionId(null)
    refetchQuestions()
  }

  const handleDeleteQuestion = async () => {
    if (!testId || !deleteConfirmId) return
    try {
      const activeResults = await getActiveResultsForTest(testId)
      if (activeResults.length > 0) {
        showError('Тестті өтіп жатқан оқушылар бар. Жою мүмкін емес')
        setDeleteConfirmId(null)
        return
      }
      await deleteQuestion(testId, deleteConfirmId)
      showSuccess('Сұрақ жойылды')
      setDeleteConfirmId(null)
      refetchQuestions()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Жою қатесі')
    }
  }

  const openAmend = (question: Question, action: 'setCorrect' | 'void' | 'restore') => {
    setAmendCorrectIndex(question.correctIndex)
    setAmendTarget({ question, action })
  }

  const handleAmend = async () => {
    if (!testId || !test || !amendTarget) return
    const { question, action } = amendTarget
    setAmending(true)
    try {
      const res = await amendQuestionFn(
        action === 'setCorrect'
          ? { testId, questionId: question.id, action, correctIndex: amendCorrectIndex }
          : { testId, questionId: question.id, action }
      )
      showSuccess(
        `Сақталды. Қайта есептелген нәтижелер: ${res.regraded}` +
          (res.pending > 0 ? `. Тест өтіп жатқандар (${res.pending}) тапсырғанда жаңа кілтпен бағаланады` : '')
      )
      if (res.activeQuestions < test.questionCount) {
        showError(
          `Белсенді сұрақтар (${res.activeQuestions}) оқушыға берілетін саннан (${test.questionCount}) аз: ` +
            `тестті жаңа бастаған оқушылар ${res.activeQuestions} сұрақ алады`
        )
      }
      setAmendTarget(null)
      refetchQuestions()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    } finally {
      setAmending(false)
    }
  }

  const handlePublishToggle = async (publish: boolean) => {
    if (!test) return
    setPublishing(true)
    try {
      await setTestPublished(test, publish)
      showSuccess(publish ? 'Тест жарияланды' : 'Тест жарияланымнан алынды')
      refetchTest()
      // Published is only half the job: students see the test once it is assigned to classes
      if (publish) setAssignOpen('afterPublish')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    } finally {
      setPublishing(false)
    }
  }

  // Спиннер — только при первой загрузке этого теста: refetch после правок не прячет страницу
  // (иначе она мигает, а окно назначения после публикации пересоздаётся)
  const firstLoad = (loadingTest && test?.id !== testId) || (loadingQuestions && !questions)
  if (firstLoad || loadingBanks) return <LoadingSpinner />
  if (!test) return <p className="text-gray-500">Тест табылмады</p>

  const voidedCount = questions?.filter((q) => q.voided).length ?? 0
  // Questions students can get: voided ones are not given out
  const bankCount = (questions?.length ?? 0) - voidedCount
  const isPublished = test.published
  // Admin closed the bank: moderators only look (admin still edits)
  const testBank = banks.find((b) => b.id === test.testBankId)
  const isLocked = user?.role === 'moderator' && !!testBank && !isBankOpen(testBank)
  const canEditQuestions = !isPublished && !isLocked
  // Students have started the test: options and the key are frozen (firestore.rules),
  // single questions can't be deleted — fixes go through amendQuestion (regrades results)
  const inUse = test.inUse === true
  const canDeleteQuestions = canEditQuestions && !inUse
  // Answer-key fix and voiding regrade results, so they stay available on a published test
  const canAmend = !isLocked
  const canFixKey = canAmend && (isPublished || inUse)
  // Publish panel: drafts need enough questions; a published test still needs classes
  const missingQuestions = Math.max(0, test.questionCount - bankCount)
  const assignedCount = classes?.filter((c) => !c.archived && c.assignedTests?.includes(test.id)).length ?? 0

  return (
    <div>
      {/* Header */}
      <PageHeader
        back={backToBank && test.testBankId ? { to: `/admin/test-banks/${test.testBankId}`, label: 'Банкке оралу' } : { to: backTo, label: backLabel }}
        title={test.title}
        subtitle={<>{test.subject} &middot; {test.timeLimit} мин &middot; оқушыға {test.questionCount} сұрақ</>}
        actions={!isLocked && (
          <Button variant="secondary" onClick={openEditMeta}>
            <span className="sm:hidden">Параметрлер</span>
            <span className="hidden sm:inline">Тест параметрлері</span>
          </Button>
        )}
      />

      {isLocked && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4 text-sm text-amber-800">
          🔒 Тест банкі ({formatBankTitle(testBank)}) әкімші тарапынан жабылған: тестті тек қарауға болады.
          Өзгерту қажет болса, әкімшіге хабарласыңыз.
        </div>
      )}

      {isPublished && !isLocked && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4 text-sm text-amber-800">
          Тест жарияланған. Сұрақтардың мәтінін өзгерту үшін алдымен жарияланымнан алыңыз. Параметрлерді өзгертуге болады.
          <div className="mt-1">
            Сұрақта қате табылса, жарияланымнан алмай-ақ дұрыс жауапты түзетуге немесе сұрақты есептен шығаруға болады:
            нәтижелер автоматты түрде қайта есептеледі.
          </div>
        </div>
      )}

      {!isPublished && inUse && !isLocked && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4 text-sm text-amber-800">
          Бұл тестті оқушылар тапсырған. Сұрақ мәтінін түзетуге болады, ал жауап нұсқалары мен дұрыс жауап
          өзгермейді: дұрыс жауапты «Дұрыс жауапты түзету» арқылы өзгертіңіз, қате сұрақты есептен шығарыңыз —
          нәтижелер қайта есептеледі. Жаңа сұрақтар қосуға болады.
        </div>
      )}

      {/* Bank counter */}
      <div className="bg-blue-50 rounded-lg px-4 py-3 mb-4 text-sm text-blue-700">
        Банкте: <strong>{bankCount}</strong> сұрақ, оқушы алады: <strong>{test.questionCount}</strong>
        {voidedCount > 0 && (
          <span className="ml-2 text-gray-600">(есептен шығарылған: {voidedCount})</span>
        )}
        {bankCount < test.questionCount && (canEditQuestions || voidedCount > 0) && (
          <span className="text-red-600 ml-2">
            {canEditQuestions
              ? '(жариялау үшін сұрақтар жеткіліксіз)'
              : `(жаңа бастаған оқушылар ${bankCount} сұрақ алады)`}
          </span>
        )}
      </div>

      {/* AI Generator toggle */}
      {canEditQuestions && (
        <div className="mb-6">
          <Button
            variant={showAIGenerator ? 'secondary' : 'primary'}
            onClick={() => setShowAIGenerator(!showAIGenerator)}
            className="w-full sm:w-auto"
          >
            {showAIGenerator ? 'AI генераторды жасыру' : 'AI арқылы сұрақтар жасау'}
          </Button>
        </div>
      )}

      {canEditQuestions && showAIGenerator && testId && (
        <div className="mb-6">
          <AIQuestionGenerator
            testId={testId}
            subject={test.subject}
            language={test.language}
            classLevel={test.classLevel}
            onQuestionsAdded={refetchQuestions}
          />
        </div>
      )}

      {/* Questions list */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Сұрақтар банкі</h2>
        {canEditQuestions && !showAddForm && (
          <Button onClick={() => setShowAddForm(true)}>
            <span className="sm:hidden">Сұрақ қосу</span>
            <span className="hidden sm:inline">Қолмен сұрақ қосу</span>
          </Button>
        )}
      </div>

      {canEditQuestions && showAddForm && (
        <div className="mb-4">
          <QuestionForm onSubmit={handleAddQuestion} onCancel={() => setShowAddForm(false)} />
        </div>
      )}

      {questions && questions.length > 0 ? (
        <div className="flex flex-col gap-3">
          {questions.map((q, idx) => (
            <div key={q.id} className={`rounded-xl shadow-sm p-3 sm:p-4 ${q.voided ? 'bg-gray-100' : 'bg-white'}`}>
              {canEditQuestions && editingQuestionId === q.id ? (
                <QuestionForm
                  initialData={{ text: q.text, options: q.options, correctIndex: q.correctIndex }}
                  onSubmit={(data) => handleUpdateQuestion(q.id, data)}
                  onCancel={() => setEditingQuestionId(null)}
                  textOnly={inUse}
                />
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    {q.voided && (
                      <div className="mb-2">
                        <Badge variant="warning">Есептен шығарылған — бағаға әсер етпейді, оқушыларға берілмейді</Badge>
                      </div>
                    )}
                    <p className="text-sm font-medium text-gray-900">
                      <span className="text-gray-400 mr-2">#{idx + 1}</span>
                      <MathText text={q.text} />
                    </p>
                    <div className="mt-2 flex flex-col gap-1">
                      {q.options.map((opt, i) => (
                        <div
                          key={i}
                          className={`text-sm px-2 py-1 rounded ${
                            i === q.correctIndex
                              ? 'bg-green-50 text-green-700 font-medium'
                              : 'text-gray-600'
                          }`}
                        >
                          {String.fromCharCode(65 + i)}. <MathText text={opt} />
                        </div>
                      ))}
                    </div>
                  </div>
                  {/* Телефон: действия вопроса в меню «⋯» */}
                  {(canEditQuestions || canAmend) && (
                    <div className="sm:hidden -mr-1.5 -mt-1.5 shrink-0">
                      <ActionMenu
                        title={`#${idx + 1}`}
                        items={[
                          canEditQuestions && { label: 'Өңдеу', onClick: () => setEditingQuestionId(q.id) },
                          canFixKey && !q.voided && {
                            label: 'Дұрыс жауапты түзету',
                            onClick: () => openAmend(q, 'setCorrect'),
                          },
                          canAmend && {
                            label: q.voided ? 'Есепке қайтару' : 'Есептен шығару',
                            onClick: () => openAmend(q, q.voided ? 'restore' : 'void'),
                          },
                          canDeleteQuestions && { label: 'Жою', variant: 'danger', onClick: () => setDeleteConfirmId(q.id) },
                        ]}
                      />
                    </div>
                  )}
                  {(canEditQuestions || canAmend) && (
                    <div className="hidden sm:flex flex-col items-end gap-1 ml-4 shrink-0">
                      {canEditQuestions && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setEditingQuestionId(q.id)}
                            className="text-sm text-blue-600 hover:text-blue-800 cursor-pointer"
                          >
                            Өңдеу
                          </button>
                          {canDeleteQuestions && (
                            <button
                              onClick={() => setDeleteConfirmId(q.id)}
                              className="text-sm text-red-600 hover:text-red-800 cursor-pointer"
                            >
                              Жою
                            </button>
                          )}
                        </div>
                      )}
                      {/* On a draft nobody has taken the key is fixed via Өңдеу; void/restore work in every state */}
                      {canFixKey && !q.voided && (
                        <button
                          onClick={() => openAmend(q, 'setCorrect')}
                          className="text-sm text-blue-600 hover:text-blue-800 cursor-pointer"
                        >
                          Дұрыс жауапты түзету
                        </button>
                      )}
                      {canAmend && (
                        <button
                          onClick={() => openAmend(q, q.voided ? 'restore' : 'void')}
                          className="text-sm text-amber-700 hover:text-amber-900 cursor-pointer"
                        >
                          {q.voided ? 'Есепке қайтару' : 'Есептен шығару'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        !showAddForm && (
          <p className="text-gray-500 text-center py-8">
            {canEditQuestions ? 'Сұрақтар әлі жоқ. Алғашқы сұрақты қосыңыз.' : 'Сұрақтар жоқ.'}
          </p>
        )
      )}

      {/* Панель публикации: закреплена внизу экрана — статус теста и следующий шаг всегда на виду */}
      {!isLocked && (
        <div className="sticky bottom-0 z-10 -mx-4 sm:-mx-6 -mb-4 sm:-mb-6 mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-gray-200 bg-white px-4 sm:px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="min-w-0 flex-1 text-sm">
            {isPublished ? (
              <>
                <Badge variant="success">Жарияланған</Badge>{' '}
                {classes && (
                  assignedCount > 0 ? (
                    <span className="text-gray-600">Сыныптар: {classNamesUsing(test.id, classes ?? [])}</span>
                  ) : (
                    <span className="text-red-600">Ешбір сыныпқа тағайындалмаған — оқушылар көрмейді</span>
                  )
                )}
              </>
            ) : (
              <>
                <Badge variant="warning">Жоба</Badge>{' '}
                <span className="text-gray-600">
                  {bankCount} / {test.questionCount} сұрақ
                </span>
                {missingQuestions > 0 && (
                  <span className="text-red-600"> · жариялау үшін тағы {missingQuestions} сұрақ керек</span>
                )}
              </>
            )}
          </div>
          <div className="flex w-full sm:w-auto gap-2">
            {isPublished ? (
              <>
                <Button
                  variant="secondary"
                  isLoading={publishing}
                  onClick={() => void handlePublishToggle(false)}
                  className="flex-1 sm:flex-none"
                >
                  Жариялаудан алу
                </Button>
                <Button
                  variant={assignedCount > 0 ? 'secondary' : 'primary'}
                  disabled={!classes || !testBank}
                  onClick={() => setAssignOpen('manual')}
                  className="flex-1 sm:flex-none"
                >
                  Сыныптарға тағайындау
                </Button>
              </>
            ) : (
              <Button
                isLoading={publishing}
                disabled={missingQuestions > 0}
                onClick={() => void handlePublishToggle(true)}
                className="w-full sm:w-auto"
              >
                Жариялау
              </Button>
            )}
          </div>
        </div>
      )}

      {assignOpen && testBank && classes && (
        <AssignTestModal
          key={test.id}
          test={test}
          bank={testBank}
          classes={classes}
          justPublished={assignOpen === 'afterPublish'}
          onClose={() => setAssignOpen(null)}
          onAssigned={() => {
            setAssignOpen(null)
            refetchClasses()
          }}
        />
      )}

      {/* Amend Question Modal: answer key fix / void / restore */}
      <Modal
        isOpen={!!amendTarget}
        onClose={() => !amending && setAmendTarget(null)}
        title={
          amendTarget?.action === 'setCorrect'
            ? 'Дұрыс жауапты түзету'
            : amendTarget?.action === 'void'
              ? 'Сұрақты есептен шығару керек пе?'
              : 'Сұрақты есепке қайтару керек пе?'
        }
      >
        {amendTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-sm font-medium text-gray-900">
              <MathText text={amendTarget.question.text} />
            </p>

            {amendTarget.action === 'setCorrect' ? (
              <div className="flex flex-col gap-1">
                {amendTarget.question.options.map((opt, i) => (
                  <label
                    key={i}
                    className={`flex items-start gap-2 text-sm px-2 py-1 pointer-coarse:py-2.5 rounded cursor-pointer ${
                      i === amendCorrectIndex ? 'bg-green-50 text-green-700 font-medium' : 'text-gray-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="amend-correct"
                      checked={i === amendCorrectIndex}
                      onChange={() => setAmendCorrectIndex(i)}
                      className="mt-0.5 shrink-0 cursor-pointer pointer-coarse:size-5"
                    />
                    <span className="min-w-0">
                      {String.fromCharCode(65 + i)}. <MathText text={opt} />
                      {i === amendTarget.question.correctIndex && (
                        <span className="text-xs text-gray-400 ml-1">(қазір дұрыс)</span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            ) : null}

            <p className="text-sm text-gray-600">
              {amendTarget.action === 'setCorrect' &&
                'Аяқталған нәтижелер жаңа жауап бойынша қайта есептеледі. Тест өтіп жатқан оқушылар тапсырғанда жаңа жауаппен бағаланады.'}
              {amendTarget.action === 'void' &&
                'Сұрақ барлық оқушылардың бағасынан алынып тасталады: жалпы сұрақтар санына да кірмейді. ' +
                  'Аяқталған нәтижелер қайта есептеледі. Тестті әлі бастамаған оқушыларға бұл сұрақ берілмейді.'}
              {amendTarget.action === 'restore' &&
                'Сұрақ қайтадан бағаланады. Аяқталған нәтижелер қайта есептеледі.'}
            </p>

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAmendTarget(null)} disabled={amending}>Болдырмау</Button>
              <Button
                variant={amendTarget.action === 'void' ? 'danger' : 'primary'}
                isLoading={amending}
                disabled={amendTarget.action === 'setCorrect' && amendCorrectIndex === amendTarget.question.correctIndex}
                onClick={() => void handleAmend()}
              >
                {amendTarget.action === 'setCorrect'
                  ? 'Сақтау'
                  : amendTarget.action === 'void'
                    ? 'Есептен шығару'
                    : 'Есепке қайтару'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal isOpen={!!deleteConfirmId} onClose={() => setDeleteConfirmId(null)} title="Сұрақты жою керек пе?">
        <p className="text-sm text-gray-600 mb-6">Сұрақ қалпына келтіру мүмкіндігінсіз жойылады.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteConfirmId(null)}>Болдырмау</Button>
          <Button variant="danger" onClick={handleDeleteQuestion}>Жою</Button>
        </div>
      </Modal>

      {/* Edit Meta Modal */}
      <Modal
        isOpen={editMetaOpen}
        onClose={() => setEditMetaOpen(false)}
        title="Тест параметрлері"
        // Кнопки закреплены внизу шторки — длинная форма прокручивается под ними
        footer={
          <>
            <Button variant="secondary" type="button" onClick={() => setEditMetaOpen(false)} className="flex-1 sm:flex-none">Болдырмау</Button>
            <Button type="submit" form="edit-meta-form" isLoading={savingMeta} className="flex-1 sm:flex-none">Сақтау</Button>
          </>
        }
      >
        <form id="edit-meta-form" onSubmit={handleSaveMeta} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-gray-700">Пән</label>
            <select
              value={editSubjectId}
              onChange={(e) => setEditSubjectId(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Пәнді таңдаңыз</option>
              {subjects?.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            {metaErrors.subject && <p className="text-sm text-red-600">{metaErrors.subject}</p>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-gray-700">Сынып</label>
              <select
                value={editClassLevel}
                onChange={(e) => setEditClassLevel(Number(e.target.value) as ClassLevel)}
                className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {CLASS_LEVELS.map((l) => (
                  <option key={l} value={l}>{l} сынып</option>
                ))}
              </select>
            </div>
            <Input label="Нұсқа нөмірі" type="number" value={editVariantNumber} onChange={(e) => setEditVariantNumber(e.target.value)} min="1" error={metaErrors.variantNumber} />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-gray-700">Тіл</label>
            <select
              value={editLanguage}
              onChange={(e) => setEditLanguage(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>{l.label}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Уақыт шегі (мин)" type="number" value={editTimeLimit} onChange={(e) => setEditTimeLimit(e.target.value)} min="1" error={metaErrors.timeLimit} />
            <Input label="Оқушыға арналған сұрақтар саны" type="number" value={editQuestionCount} onChange={(e) => setEditQuestionCount(e.target.value)} min="1" error={metaErrors.questionCount} />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-gray-700">Қол жетімді құралдар</label>
            <div className="flex flex-col gap-2 px-3 py-2 border border-gray-200 rounded-lg">
              <label className="flex items-center gap-2 py-0.5 pointer-coarse:py-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editAllowCalculator}
                  onChange={(e) => setEditAllowCalculator(e.target.checked)}
                  className="w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5 cursor-pointer"
                />
                🧮 Калькулятор
              </label>
              <label className="flex items-center gap-2 py-0.5 pointer-coarse:py-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editAllowPeriodicTable}
                  onChange={(e) => setEditAllowPeriodicTable(e.target.checked)}
                  className="w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5 cursor-pointer"
                />
                ⚛️ Менделеев кестесі
              </label>
              <label className="flex items-center gap-2 py-0.5 pointer-coarse:py-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editAllowSolubilityTable}
                  onChange={(e) => setEditAllowSolubilityTable(e.target.checked)}
                  className="w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5 cursor-pointer"
                />
                💧 Ерігіштік кестесі
              </label>
              <label className="flex items-center gap-2 py-0.5 pointer-coarse:py-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editAllowActivitySeries}
                  onChange={(e) => setEditAllowActivitySeries(e.target.checked)}
                  className="w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5 cursor-pointer"
                />
                ⚡ Металдардың белсенділік қатары
              </label>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  )
}
