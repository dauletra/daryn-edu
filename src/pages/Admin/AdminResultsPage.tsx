import { useState, useMemo, useEffect } from 'react'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getClasses, getUsersByIds, getResultsByBankAndClass, getTestsByBank, resetStudentTestAccess } from '@/services/db'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/context/ToastContext'
import { useBank } from '@/context/BankContext'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { DataTable } from '@/components/ui/DataTable'
import { getGrade, getScoreColor, getGradeColor, getResultTotal } from '@/utils/scoreUtils'
import { formatDuration } from '@/utils/timeUtils'
import { classesOfYear, studentsOfClasses } from '@/utils/academicYear'
import type { TestResult, AppUser } from '@/types'
import { ParentReportsModal } from './ParentReportsModal'
import { ResultsTabs } from '@/components/layout/ResultsTabs'

export function AdminResultsPage() {
  const { user } = useAuth()
  const { showSuccess, showError } = useToast()
  const { selectedBankId, selectedBank, loading: loadingBanks } = useBank()
  const { data: classes, loading: loadingClasses } = useFirestoreQuery(() => getClasses())
  // Результаты — только выбранного банка, поэтому и авторы нужны только его тестов
  const { data: tests } = useFirestoreQuery(
    () => (selectedBankId ? getTestsByBank(selectedBankId) : Promise.resolve([])),
    [selectedBankId]
  )
  const [filterClassId, setFilterClassId] = useState('')
  const [filterSubjectId, setFilterSubjectId] = useState('')
  const [confirmReset, setConfirmReset] = useState<{ studentId: string; studentName: string; testId: string } | null>(null)
  const [resetting, setResetting] = useState(false)
  const [parentReportsOpen, setParentReportsOpen] = useState(false)
  const isAdmin = user?.role === 'admin'

  // Reset class/subject filters when bank changes
  useEffect(() => {
    setFilterClassId('')
    setFilterSubjectId('')
  }, [selectedBankId])

  const { data: classResults, loading: loadingResults, refetch: refetchResults } = useFirestoreQuery(
    () => selectedBankId && filterClassId
      ? getResultsByBankAndClass(selectedBankId, filterClassId)
      : Promise.resolve([]),
    [selectedBankId, filterClassId]
  )

  // Map testId → createdBy for ownership check
  const testsCreatorMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const t of tests ?? []) map.set(t.id, t.createdBy)
    return map
  }, [tests])

  const canReset = (result: TestResult) => {
    if (user?.role === 'admin') return true
    return testsCreatorMap.get(result.testId) === user?.uid
  }

  const handleReset = async () => {
    if (!confirmReset) return
    setResetting(true)
    try {
      await resetStudentTestAccess(confirmReset.studentId, confirmReset.testId)
      showSuccess(`${confirmReset.studentName} үшін тестке қол жеткізу қалпына келтірілді`)
      setConfirmReset(null)
      refetchResults()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қалпына келтіру қатесі')
    } finally {
      setResetting(false)
    }
  }

  const selectedClass = useMemo(
    () => classes?.find((c) => c.id === filterClassId) ?? null,
    [classes, filterClassId]
  )

  const handleClassChange = (classId: string) => {
    setFilterClassId(classId)
    setFilterSubjectId('')
  }

  // Subjects that actually have results in the selected bank+class
  const activeSubjects = useMemo(() => {
    if (!classResults || !filterClassId) return []
    const seen = new Map<string, string>()
    for (const r of classResults) {
      if (!seen.has(r.subjectId)) seen.set(r.subjectId, r.subject)
    }
    return Array.from(seen.entries())
      .map(([subjectId, subjectName]) => ({ subjectId, subjectName }))
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName))
  }, [classResults, filterClassId])

  // Students of the selected class by its roster (frozen for archived classes) — только они, не вся школа
  const rosterKey = (selectedClass?.studentIds ?? []).join(',')
  const { data: students, loading: loadingStudents } = useFirestoreQuery(
    () => (rosterKey ? getUsersByIds(rosterKey.split(','), 'student') : Promise.resolve([])),
    [rosterKey]
  )
  const classStudents = useMemo(() => {
    if (!students || !selectedClass) return []
    return studentsOfClasses([selectedClass], students)
  }, [students, selectedClass])

  // Classes of the selected bank's academic year
  const bankYearClasses = useMemo(
    () =>
      classesOfYear(classes ?? [], selectedBank?.academicYear).sort(
        (a, b) => (a.classLevel ?? 99) - (b.classLevel ?? 99) || a.name.localeCompare(b.name)
      ),
    [classes, selectedBank?.academicYear]
  )

  if (loadingBanks || loadingClasses) return <LoadingSpinner />

  const canExport = !!filterClassId && !!selectedBank && !loadingResults && !loadingStudents && activeSubjects.length > 0

  const handleExport = () => void (async () => {
    if (!selectedBank) return
    const { exportClassResults } = await import('./exportClassResults')
    await exportClassResults({
      bank: selectedBank,
      className: selectedClass?.name ?? filterClassId,
      classStudents,
      bankResults: classResults ?? [],
      classId: filterClassId,
      activeSubjects,
    })
  })()

  return (
    <div>
      <PageHeader
        title="Нәтижелер"
        actions={canExport && (
          <button
            onClick={handleExport}
            className="px-3 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="sm:hidden">Excel</span>
            <span className="hidden sm:inline">Excel-ге экспорт</span>
          </button>
        )}
        menuItems={[
          // Есеп ата-аналарға — только админ (страница общая с модераторами)
          isAdmin && canExport && { label: 'Ата-аналарға есеп', onClick: () => setParentReportsOpen(true) },
        ]}
      />
      <ResultsTabs />

      {/* Filters — без сворачивания: без выбора сынып страница пустая */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 sm:gap-4 mb-6">
        {/* Class selector */}
        {selectedBankId && (
          <div className="flex items-center gap-2">
            <label htmlFor="results-class" className="text-sm text-gray-600 w-12 sm:w-auto shrink-0">Сынып:</label>
            <select
              id="results-class"
              value={filterClassId}
              onChange={(e) => handleClassChange(e.target.value)}
              className="flex-1 sm:flex-none min-w-0 px-2 py-1.5 pointer-coarse:py-2 border border-gray-300 rounded-lg text-sm bg-white"
            >
              <option value="">Сыныпты таңдаңыз</option>
              {bankYearClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}

        {/* Subject selector */}
        {filterClassId && activeSubjects.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="results-subject" className="text-sm text-gray-600 w-12 sm:w-auto shrink-0">Пән:</label>
            <select
              id="results-subject"
              value={filterSubjectId}
              onChange={(e) => setFilterSubjectId(e.target.value)}
              className="flex-1 sm:flex-none min-w-0 px-2 py-1.5 pointer-coarse:py-2 border border-gray-300 rounded-lg text-sm bg-white"
            >
              <option value="">Барлық пәндер</option>
              {activeSubjects.map((s) => (
                <option key={s.subjectId} value={s.subjectId}>{s.subjectName}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Content area */}
      {!selectedBankId ? (
        <p className="text-gray-500 text-center py-12">Беттің жоғарғы жағынан тест банкін таңдаңыз</p>
      ) : loadingResults || loadingStudents ? (
        <LoadingSpinner />
      ) : !filterClassId ? (
        <p className="text-gray-500 text-center py-12">Нәтижелерді қарау үшін сыныпты таңдаңыз</p>
      ) : filterSubjectId ? (
        <SubjectView
          bankResults={classResults ?? []}
          subjectId={filterSubjectId}
          className={selectedClass?.name ?? filterClassId}
          classStudents={classStudents}
          canReset={canReset}
          onResetRequest={(studentId, studentName, testId) =>
            setConfirmReset({ studentId, studentName, testId })
          }
        />
      ) : (
        <ClassView
          bankResults={classResults ?? []}
          activeSubjects={activeSubjects}
          classStudents={classStudents}
        />
      )}

      <Modal isOpen={!!confirmReset} onClose={() => setConfirmReset(null)} title="Нәтижені қалпына келтіру керек пе?">
        <p className="text-sm text-gray-600 mb-4">
          <strong>{confirmReset?.studentName}</strong> оқушысының нәтижесі жойылады — оқушы тестті қайта өте алады.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmReset(null)}>Болдырмау</Button>
          <Button variant="danger" isLoading={resetting} onClick={() => void handleReset()}>Қалпына келтіру</Button>
        </div>
      </Modal>

      {isAdmin && selectedBank && filterClassId && (
        <ParentReportsModal
          isOpen={parentReportsOpen}
          onClose={() => setParentReportsOpen(false)}
          bank={selectedBank}
          className={selectedClass?.name ?? filterClassId}
          classStudents={classStudents}
          bankResults={classResults ?? []}
          classId={filterClassId}
          activeSubjects={activeSubjects}
        />
      )}
    </div>
  )
}

// ─── View 1: Cross-subject table ────────────────────────────────────────────

interface SubjectMeta { subjectId: string; subjectName: string }

interface ClassViewProps {
  bankResults: TestResult[]
  activeSubjects: SubjectMeta[]
  classStudents: AppUser[]
}

function ClassView({ bankResults, activeSubjects, classStudents }: ClassViewProps) {
  // Map: studentId → subjectId → TestResult
  const resultMap = useMemo(() => {
    const map = new Map<string, Map<string, TestResult>>()
    for (const r of bankResults) {
      if (!map.has(r.studentId)) map.set(r.studentId, new Map())
      map.get(r.studentId)!.set(r.subjectId, r)
    }
    return map
  }, [bankResults])

  // Max question count per subject (for header label)
  const subjectTotals = useMemo(() => {
    const map = new Map<string, number>()
    for (const r of bankResults) {
      const cur = map.get(r.subjectId) ?? 0
      map.set(r.subjectId, Math.max(cur, getResultTotal(r)))
    }
    return map
  }, [bankResults])

  const rows = useMemo(() => {
    return classStudents
      .map((student) => {
        const bySubject = resultMap.get(student.uid) ?? new Map<string, TestResult>()
        let totalCorrect = 0
        let totalQuestions = 0
        for (const r of bySubject.values()) {
          totalCorrect += r.correctCount
          totalQuestions += getResultTotal(r)
        }
        const totalPct = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : null
        return { student, bySubject, totalCorrect, totalQuestions, totalPct }
      })
      .sort((a, b) => (b.totalPct ?? -1) - (a.totalPct ?? -1))
  }, [classStudents, resultMap])

  if (rows.length === 0) {
    return <p className="text-gray-500 text-center py-8">Таңдалған сынып үшін деректер жоқ</p>
  }

  // Матрица остаётся таблицей: прокрутка по горизонтали, колонка «Оқушы» закреплена
  return (
    <div className="bg-white rounded-xl shadow-sm overflow-x-auto">
      <table className="w-full">
        <thead className="bg-gray-50">
          <tr>
            <th className="text-center px-3 py-3 text-sm font-medium text-gray-500 whitespace-nowrap">#</th>
            <th className="sticky left-0 z-10 bg-gray-50 text-left px-4 py-3 text-sm font-medium text-gray-500 whitespace-nowrap">Оқушы</th>
            {activeSubjects.map((s) => (
              <th key={s.subjectId} className="text-center px-3 py-3 text-sm font-medium text-gray-500 whitespace-nowrap">
                {s.subjectName}
                {subjectTotals.has(s.subjectId) && (
                  <span className="text-gray-400 font-normal"> [{subjectTotals.get(s.subjectId)}]</span>
                )}
              </th>
            ))}
            <th className="text-center px-3 py-3 text-sm font-medium text-gray-500 whitespace-nowrap">Барлығы</th>
            <th className="text-center px-3 py-3 text-sm font-medium text-gray-500 whitespace-nowrap">%</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map(({ student, bySubject, totalCorrect, totalQuestions, totalPct }, i) => (
            <tr key={student.uid} className="group hover:bg-gray-50">
              <td className="px-3 py-3 text-sm text-center text-gray-400 whitespace-nowrap">{i + 1}</td>
              <td className="sticky left-0 z-10 bg-white group-hover:bg-gray-50 px-4 py-3 text-sm font-medium text-gray-900 whitespace-nowrap">{student.name}</td>
              {activeSubjects.map((s) => {
                const r = bySubject.get(s.subjectId)
                return (
                  <td key={s.subjectId} className="px-3 py-3 text-sm text-center text-gray-700">
                    {r ? r.correctCount : <span className="text-gray-300">—</span>}
                  </td>
                )
              })}
              <td className="px-3 py-3 text-sm text-center text-gray-700 whitespace-nowrap">
                {totalQuestions > 0 ? `${totalCorrect}/${totalQuestions}` : <span className="text-gray-300">—</span>}
              </td>
              <td className="px-3 py-3 text-center">
                {totalPct !== null ? <ScoreBadge score={totalPct} /> : <span className="text-gray-300">—</span>}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-gray-50 border-t-2 border-gray-200">
          <tr>
            <td />
            <td className="sticky left-0 z-10 bg-gray-50 px-4 py-3 text-sm font-semibold text-gray-600 whitespace-nowrap">Орташа</td>
            {activeSubjects.map((s) => {
              const scores = rows.map((r) => r.bySubject.get(s.subjectId)?.correctCount).filter((v): v is number => v !== undefined)
              const avg = scores.length > 0 ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : null
              return (
                <td key={s.subjectId} className="px-3 py-3 text-sm text-center font-medium text-gray-700 whitespace-nowrap">
                  {avg ?? <span className="text-gray-300">—</span>}
                </td>
              )
            })}
            {(() => {
              const withResults = rows.filter((r) => r.totalQuestions > 0)
              const sumCorrect = withResults.reduce((a, r) => a + r.totalCorrect, 0)
              const sumTotal = withResults.reduce((a, r) => a + r.totalQuestions, 0)
              const avgPct = withResults.length > 0
                ? Math.round(withResults.reduce((a, r) => a + (r.totalPct ?? 0), 0) / withResults.length)
                : null
              return (
                <>
                  <td className="px-3 py-3 text-sm text-center font-medium text-gray-700 whitespace-nowrap">
                    {sumTotal > 0 ? `${(sumCorrect / withResults.length).toFixed(1)}/${(sumTotal / withResults.length).toFixed(1)}` : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-3 py-3 text-center">
                    {avgPct !== null ? <ScoreBadge score={avgPct} /> : <span className="text-gray-300">—</span>}
                  </td>
                </>
              )
            })()}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

// ─── View 2: Subject grade list ──────────────────────────────────────────────

interface SubjectViewProps {
  bankResults: TestResult[]
  subjectId: string
  className: string
  classStudents: AppUser[]
  canReset?: (result: TestResult) => boolean
  onResetRequest?: (studentId: string, studentName: string, testId: string) => void
}

function SubjectView({ bankResults, subjectId, className, classStudents, canReset, onResetRequest }: SubjectViewProps) {
  const resultMap = useMemo(() => {
    const map = new Map<string, TestResult>()
    for (const r of bankResults) {
      if (r.subjectId === subjectId) {
        map.set(r.studentId, r)
      }
    }
    return map
  }, [bankResults, subjectId])

  const rows = useMemo(() => {
    return classStudents
      .map((student) => ({ student, result: resultMap.get(student.uid) ?? null }))
      .sort((a, b) => (b.result?.score ?? -1) - (a.result?.score ?? -1))
  }, [classStudents, resultMap])

  const subjectTotal = useMemo(() => {
    let max = 0
    for (const r of resultMap.values()) max = Math.max(max, getResultTotal(r))
    return max > 0 ? max : null
  }, [resultMap])

  if (rows.length === 0) {
    return <p className="text-gray-500 text-center py-8">Таңдалған сыныпта оқушылар жоқ</p>
  }

  const dash = <span className="text-gray-300">—</span>
  type Row = (typeof rows)[number] & { index: number }
  const indexedRows: Row[] = rows.map((r, index) => ({ ...r, index }))

  // Средние — отдельной строкой под таблицей (у DataTable нет tfoot)
  const withResults = rows.filter((r) => r.result !== null)
  const summary = withResults.length === 0 ? null : {
    avgScore: Math.round(withResults.reduce((a, r) => a + r.result!.score, 0) / withResults.length),
    avgGrade: (withResults.reduce((a, r) => a + getGrade(r.result!.score), 0) / withResults.length).toFixed(1),
    avgCorrect: (withResults.reduce((a, r) => a + r.result!.correctCount, 0) / withResults.length).toFixed(1),
  }

  return (
    <div>
      <DataTable<Row>
        rows={indexedRows}
        rowKey={(r) => r.student.uid}
        columns={[
          { key: 'n', header: '#', cell: (r) => r.index + 1, align: 'center', hideOnMobile: true, className: 'text-gray-400' },
          { key: 'name', header: 'Оқушы', cell: (r) => r.student.name, primary: true, className: 'font-medium text-gray-900' },
          { key: 'class', header: 'Сынып', cell: () => className, align: 'center', hideOnMobile: true, className: 'text-gray-600' },
          {
            key: 'correct',
            header: <>Балл{subjectTotal !== null && <span className="text-gray-400 font-normal"> [{subjectTotal}]</span>}</>,
            cell: (r) => (r.result ? r.result.correctCount : dash),
            align: 'center',
          },
          { key: 'pct', header: '%', cell: (r) => (r.result ? <ScoreBadge score={r.result.score} /> : dash), align: 'center' },
          { key: 'grade', header: 'Баға', cell: (r) => (r.result ? <GradeBadge score={r.result.score} /> : dash), align: 'center' },
          {
            key: 'time',
            header: 'Уақыты',
            cell: (r) => (r.result?.submittedAt && r.result.startedAt
              ? formatDuration(r.result.startedAt, r.result.submittedAt)
              : dash),
            align: 'center',
            className: 'text-gray-500 whitespace-nowrap',
          },
        ]}
        actions={canReset || onResetRequest
          ? ({ student, result }) => [
              result && canReset?.(result) && onResetRequest && {
                label: 'Қалпына келтіру',
                variant: 'danger' as const,
                onClick: () => onResetRequest(student.uid, student.name, result.testId),
              },
            ]
          : undefined}
      />

      {summary && (
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl bg-gray-50 border border-gray-200 px-4 py-3 text-sm">
          <span className="font-semibold text-gray-600">Орташа</span>
          <span className="text-gray-600">Балл: <span className="font-medium text-gray-800">{summary.avgCorrect}</span></span>
          <span className="flex items-center gap-1.5 text-gray-600">%: <ScoreBadge score={summary.avgScore} /></span>
          <span className="text-gray-600">Баға: <span className="font-bold text-gray-900">{summary.avgGrade}</span></span>
        </div>
      )}
    </div>
  )
}

// ─── Shared UI components ────────────────────────────────────────────────────

function ScoreBadge({ score }: { score: number }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-sm font-medium ${getScoreColor(score)}`}>
      {score}%
    </span>
  )
}

function GradeBadge({ score }: { score: number }) {
  const grade = getGrade(score)
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-sm font-bold ${getGradeColor(grade)}`}>
      {grade}
    </span>
  )
}
