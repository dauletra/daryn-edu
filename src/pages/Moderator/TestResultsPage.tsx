import { useState, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getTest, getResultsByTest, getUsersByIds, getQuestionsByIds, resetStudentTestAccess, markStudentAbsence, getAbsencesByTest } from '@/services/db'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/context/ToastContext'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { Badge } from '@/components/ui/Badge'
import { getScoreVariant, getResultTotal } from '@/utils/scoreUtils'
import { formatDuration } from '@/utils/timeUtils'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { MathText } from '@/components/ui/MathText'
import { PageHeader } from '@/components/ui/PageHeader'
import { DataTable } from '@/components/ui/DataTable'
import { StatGrid, StatCard } from '@/components/ui/StatGrid'
import { ActionMenu } from '@/components/ui/ActionMenu'
import { TestViolations } from '@/components/feedback/TestViolations'
import type { TestResult, Question } from '@/types'

const CURRENT_YEAR = new Date().getFullYear()
const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4']
const YEARS = [CURRENT_YEAR - 1, CURRENT_YEAR, CURRENT_YEAR + 1]

export function TestResultsPage() {
  const { id: testId } = useParams<{ id: string }>()
  const { user } = useAuth()
  const { showSuccess, showError } = useToast()
  const { data: test, loading: loadingTest } = useFirestoreQuery(() => getTest(testId!), [testId])
  // Rules: an attempt is reset by the test's author or an admin
  const canReset = user?.role === 'admin' || (!!test && test.createdBy === user?.uid)
  const { data: results, loading: loadingResults, refetch: refetchResults } = useFirestoreQuery(
    () => getResultsByTest(testId!),
    [testId]
  )
  const { data: absences, refetch: refetchAbsences } = useFirestoreQuery(
    () => getAbsencesByTest(testId!),
    [testId]
  )
  // Только ученики этого теста (результаты и отсутствия), а не вся школа
  const studentIdsKey = useMemo(
    () => [...new Set([...(results ?? []).map((r) => r.studentId), ...(absences ?? []).map((a) => a.studentId)])].sort().join(','),
    [results, absences]
  )
  const { data: students, loading: loadingStudents } = useFirestoreQuery(
    () => (studentIdsKey ? getUsersByIds(studentIdsKey.split(','), 'student') : Promise.resolve([])),
    [studentIdsKey]
  )
  const studentById = useMemo(() => new Map((students ?? []).map((s) => [s.uid, s])), [students])
  // Спиннер — только пока грузятся имена, которых ещё нет (после сброса попытки имена уже есть)
  const namesPending = loadingStudents && studentIdsKey.split(',').some((uid) => uid && !studentById.has(uid))

  const [filterYear, setFilterYear] = useState(CURRENT_YEAR)
  const [filterQuarter, setFilterQuarter] = useState('')
  const [expandedResultId, setExpandedResultId] = useState<string | null>(null)
  const [expandedQuestions, setExpandedQuestions] = useState<Question[]>([])
  const [confirmReset, setConfirmReset] = useState<{ studentId: string; studentName: string } | null>(null)
  const [absenceModal, setAbsenceModal] = useState<{ studentId: string; studentName: string } | null>(null)
  const [absenceReason, setAbsenceReason] = useState('')

  const filteredResults = useMemo(() => {
    if (!results) return []
    return results
      .filter((r) => r.status === 'completed')
      .filter((r) => {
        if (filterQuarter && r.quarter !== `${filterYear}-${filterQuarter}`) return false
        if (!filterQuarter && r.year !== filterYear) return false
        return true
      })
      .sort((a, b) => b.score - a.score)
  }, [results, filterYear, filterQuarter])

  const stats = useMemo(() => {
    if (filteredResults.length === 0) return null
    const scores = filteredResults.map((r) => r.score)
    return {
      count: filteredResults.length,
      avg: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
      max: Math.max(...scores),
      min: Math.min(...scores),
    }
  }, [filteredResults])

  const getStudentName = (uid: string) => {
    return studentById.get(uid)?.name ?? uid
  }

  const handleExpandResult = async (result: TestResult) => {
    if (expandedResultId === result.id) {
      setExpandedResultId(null)
      return
    }
    setExpandedResultId(result.id)
    if (testId) {
      const qs = await getQuestionsByIds(testId, result.questionIds)
      setExpandedQuestions(qs)
    }
  }

  const handleResetAccess = async () => {
    if (!confirmReset || !testId) return
    try {
      await resetStudentTestAccess(confirmReset.studentId, testId)
      showSuccess(`${confirmReset.studentName} үшін тестке қол жеткізу қайта орнатылды`)
      setConfirmReset(null)
      refetchResults()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қайта орнату қатесі')
    }
  }

  const handleMarkAbsence = async () => {
    if (!absenceModal || !testId || !user) return
    if (!absenceReason.trim()) {
      showError('Себебін көрсетіңіз')
      return
    }
    try {
      const student = studentById.get(absenceModal.studentId)
      await markStudentAbsence({
        studentId: absenceModal.studentId,
        classId: student?.classId || '',
        testId,
        reason: absenceReason.trim(),
        markedBy: user.uid,
      })
      showSuccess(`${absenceModal.studentName} болмағаны белгіленді`)
      setAbsenceModal(null)
      setAbsenceReason('')
      refetchAbsences()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    }
  }

  if (loadingTest || loadingResults || namesPending) return <LoadingSpinner />
  if (!test) return <p className="text-gray-500">Тест табылмады</p>

  const filterSelectClass =
    'flex-1 sm:flex-none min-w-0 px-2 py-1.5 pointer-coarse:py-2 border border-gray-300 rounded-lg text-sm bg-white'

  return (
    <div>
      <PageHeader
        back={{ to: '/moderator/tests', label: 'Тесттерге оралу' }}
        title={test.title}
        subtitle={test.subject}
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 sm:gap-4 mb-6">
        <div className="flex flex-1 sm:flex-none items-center gap-2">
          <label htmlFor="results-year" className="text-sm text-gray-600">Жыл:</label>
          <select
            id="results-year"
            value={filterYear}
            onChange={(e) => setFilterYear(Number(e.target.value))}
            className={filterSelectClass}
          >
            {YEARS.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-1 sm:flex-none items-center gap-2">
          <label htmlFor="results-quarter" className="text-sm text-gray-600">Тоқсан:</label>
          <select
            id="results-quarter"
            value={filterQuarter}
            onChange={(e) => setFilterQuarter(e.target.value)}
            className={filterSelectClass}
          >
            <option value="">Барлығы</option>
            {QUARTERS.map((q) => (
              <option key={q} value={q}>{q}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Stats */}
      {stats && (
        <StatGrid cols={4}>
          <StatCard label="Тапсырды" value={stats.count} />
          <StatCard label="Орташа балл" value={`${stats.avg}%`} tone="blue" />
          <StatCard label="Үздік" value={`${stats.max}%`} tone="green" />
          <StatCard label="Ең төмен" value={`${stats.min}%`} tone="red" />
        </StatGrid>
      )}

      {/* Absences */}
      {absences && absences.length > 0 && (
        <div className="mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-2">Болмағандар</h2>
          <DataTable
            rows={absences}
            rowKey={(a) => a.id}
            columns={[
              { key: 'student', header: 'Оқушы', cell: (a) => getStudentName(a.studentId), primary: true, className: 'text-gray-900' },
              { key: 'reason', header: 'Себебі', cell: (a) => a.reason, className: 'text-gray-500' },
            ]}
          />
        </div>
      )}

      {/* Results: ≥ md — сетка 7 колонок, < md — карточка на ученика */}
      {filteredResults.length > 0 ? (
        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
          <div className="hidden md:flex items-center bg-gray-50 px-4 py-3">
            <div className="flex-1 grid grid-cols-7 gap-4 text-sm font-medium text-gray-500">
              <span>Оқушы</span>
              <span>Тоқсан</span>
              <span>Нәтиже</span>
              <span>Қателер</span>
              <span>Уақыты</span>
              <span>Бұзушылық</span>
              <span>Әрекеттер</span>
            </div>
            {/* место под стрелку раскрытия */}
            <span className="ml-2 w-4" aria-hidden="true" />
          </div>
          <ul className="divide-y divide-gray-100">
            {filteredResults.map((result) => {
              const studentName = getStudentName(result.studentId)
              const isExpanded = expandedResultId === result.id
              const duration = result.submittedAt && result.startedAt
                ? formatDuration(result.startedAt, result.submittedAt)
                : '—'
              const scoreBadge = (
                <Badge variant={getScoreVariant(result.score)}>
                  {result.correctCount} / {getResultTotal(result)} &middot; {result.score}%
                </Badge>
              )
              const violations = (
                <TestViolations
                  events={result.events}
                  studentName={studentName}
                  startedAt={result.startedAt}
                  device={result.device}
                />
              )
              const openReset = () => setConfirmReset({ studentId: result.studentId, studentName })
              const openAbsence = () => setAbsenceModal({ studentId: result.studentId, studentName })
              const chevron = (
                <span className="text-gray-400" aria-hidden="true">{isExpanded ? '▲' : '▼'}</span>
              )

              return (
                <li key={result.id}>
                  {/* Десктоп/планшет: строка-сетка */}
                  <div
                    className="hidden md:flex px-4 py-3 cursor-pointer hover:bg-gray-50 items-center"
                    onClick={() => handleExpandResult(result)}
                    aria-expanded={isExpanded}
                  >
                    <div className="flex-1 grid grid-cols-7 gap-4 items-center">
                      <span className="text-sm text-gray-900 break-words">{studentName}</span>
                      <span className="text-sm text-gray-500">{result.quarter}</span>
                      <span className="text-sm">{scoreBadge}</span>
                      <span className="text-sm text-gray-500">
                        {result.wrongQuestionIds.length} қате
                      </span>
                      <span className="text-sm text-gray-500">{duration}</span>
                      <span className="text-sm" onClick={(e) => e.stopPropagation()}>
                        {violations}
                      </span>
                      <div className="flex flex-wrap gap-x-3 gap-y-1" onClick={(e) => e.stopPropagation()}>
                        {canReset && (
                          <button
                            onClick={openReset}
                            className="py-1 pointer-coarse:py-2 text-xs text-orange-600 hover:text-orange-800 cursor-pointer"
                          >
                            Қайта орнату
                          </button>
                        )}
                        <button
                          onClick={openAbsence}
                          className="py-1 pointer-coarse:py-2 text-xs text-gray-600 hover:text-gray-800 cursor-pointer"
                        >
                          Болмаған
                        </button>
                      </div>
                    </div>
                    <span className="ml-2 w-4 text-center">{chevron}</span>
                  </div>

                  {/* Телефон: карточка */}
                  <div
                    className="md:hidden px-4 py-3 cursor-pointer active:bg-gray-50"
                    onClick={() => handleExpandResult(result)}
                    aria-expanded={isExpanded}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 font-medium text-gray-900 break-words">{studentName}</span>
                      <div className="-mr-2 -mt-2 flex items-center" onClick={(e) => e.stopPropagation()}>
                        <ActionMenu
                          title={studentName}
                          items={[
                            canReset && { label: 'Қайта орнату', variant: 'danger', onClick: openReset },
                            { label: 'Болмаған', onClick: openAbsence },
                          ]}
                        />
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-gray-500">
                      {scoreBadge}
                      <span>{result.wrongQuestionIds.length} қате</span>
                      <span>{duration}</span>
                      <span>{result.quarter}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-sm" onClick={(e) => e.stopPropagation()}>
                        {violations}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-gray-500">
                        {isExpanded ? 'Жасыру' : 'Жауаптар'} {chevron}
                      </span>
                    </div>
                  </div>

                  {/* Expanded detail */}
                  {isExpanded && expandedQuestions.length > 0 && (
                    <div className="px-3 sm:px-4 pb-4 pt-1 bg-gray-50">
                      <div className="flex flex-col gap-2">
                        {result.questionIds.map((qId) => {
                          const question = expandedQuestions.find((q) => q.id === qId)
                          const answer = result.answers.find((a) => a.questionId === qId)
                          if (!question) return null
                          const isCorrect = answer?.correct ?? false
                          const isVoided = answer?.voided ?? false

                          // Show everything in the student's shuffled view context
                          const shuffledQ = result.shuffledQuestions?.find((q) => q.id === qId)
                          const oMap = result.optionsMap?.[qId]
                          const selectedIdx = answer?.selectedIndex ?? -1
                          // Find which shuffled position the correct answer ended up at
                          const correctShuffledPos = oMap
                            ? oMap.indexOf(question.correctIndex)
                            : question.correctIndex
                          const safeCorrectPos = correctShuffledPos >= 0 ? correctShuffledPos : question.correctIndex

                          return (
                            <div
                              key={qId}
                              className={`p-3 rounded-lg text-sm ${
                                isVoided ? 'bg-gray-100' : isCorrect ? 'bg-green-50' : 'bg-red-50'
                              }`}
                            >
                              {isVoided && (
                                <div className="mb-1">
                                  <Badge variant="warning">Есептен шығарылған — бағаға әсер етпейді</Badge>
                                </div>
                              )}
                              <p className="font-medium text-gray-900 mb-1"><MathText text={question.text} /></p>
                              <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-4">
                                <span className={isVoided ? 'text-gray-600' : isCorrect ? 'text-green-700' : 'text-red-700'}>
                                  Оқушы жауабы: {selectedIdx >= 0
                                    ? <>{String.fromCharCode(65 + selectedIdx)}. <MathText text={shuffledQ?.options[selectedIdx] ?? question.options[selectedIdx]} /></>
                                    : 'Жауапсыз'}
                                </span>
                                {!isCorrect && !isVoided && (
                                  <span className="text-green-700">
                                    Дұрыс: {String.fromCharCode(65 + safeCorrectPos)}. <MathText text={shuffledQ?.options[safeCorrectPos] ?? question.options[question.correctIndex]} />
                                  </span>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <p className="text-gray-500 text-center py-8">Бұл тестті әлі ешкім тапсырмады</p>
      )}

      {/* Reset confirmation modal */}
      <Modal isOpen={!!confirmReset} onClose={() => setConfirmReset(null)} title="Тестке қол жеткізуді қайта орнату керек пе?">
        <p className="text-sm text-gray-600 mb-4">
          <strong>{confirmReset?.studentName}</strong> үшін тест нәтижесі жойылады және оқушы тестті қайта өте алады.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmReset(null)}>Болдырмау</Button>
          <Button variant="danger" onClick={handleResetAccess}>Қайта орнату</Button>
        </div>
      </Modal>

      {/* Absence modal */}
      <Modal isOpen={!!absenceModal} onClose={() => { setAbsenceModal(null); setAbsenceReason('') }} title="Болмағанды белгілеу">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-600">
            Оқушы: <strong>{absenceModal?.studentName}</strong>
          </p>
          <div>
            <label className="text-sm font-medium text-gray-700">Себебі</label>
            <textarea
              value={absenceReason}
              onChange={(e) => setAbsenceReason(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              rows={3}
              placeholder="Болмау себебін көрсетіңіз..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setAbsenceModal(null); setAbsenceReason('') }}>Болдырмау</Button>
            <Button onClick={handleMarkAbsence}>Белгілеу</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
