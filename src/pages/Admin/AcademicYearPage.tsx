import { useMemo, useState } from 'react'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import {
  getClasses,
  promoteAcademicYearFn,
  type ClassTransitionAction,
  type PromoteAcademicYearResponse,
} from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import {
  formatAcademicYear,
  getCurrentAcademicYear,
  isActiveClass,
  promotedClassName,
} from '@/utils/academicYear'
import type { Class } from '@/types'

interface RowPlan {
  action: ClassTransitionAction
  newName: string
}

const ACTION_LABELS: Record<ClassTransitionAction, string> = {
  promote: 'Келесі сыныпқа көшіру',
  graduate: 'Бітірту (түлектер)',
  archive: 'Тек мұрағатқа',
}

const canPromote = (cls: Class) => cls.classLevel !== undefined && cls.classLevel >= 7 && cls.classLevel <= 10

function defaultPlan(cls: Class): RowPlan {
  if (cls.classLevel === 11) return { action: 'graduate', newName: '' }
  if (canPromote(cls)) return { action: 'promote', newName: promotedClassName(cls.name, cls.classLevel! + 1) }
  return { action: 'archive', newName: '' }
}

export function AcademicYearPage() {
  const { data: classes, loading, refetch } = useFirestoreQuery(() => getClasses())
  const currentYear = getCurrentAcademicYear()
  const [fromYear, setFromYear] = useState(currentYear - 1)
  const [lastResult, setLastResult] = useState<PromoteAcademicYearResponse | null>(null)

  // Active classes of fromYear; legacy classes without academicYear belong to it too
  const candidates = useMemo(
    () =>
      (classes ?? [])
        .filter((c) => isActiveClass(c) && (c.academicYear === undefined || c.academicYear === fromYear))
        .sort((a, b) => (a.classLevel ?? 99) - (b.classLevel ?? 99) || a.name.localeCompare(b.name)),
    [classes, fromYear]
  )
  const alreadyInNextYear = (classes ?? []).filter(
    (c) => isActiveClass(c) && c.academicYear === fromYear + 1
  ).length

  if (loading) return <LoadingSpinner />

  return (
    <div className="max-w-4xl">
      <h1 className="text-2xl font-bold text-gray-900 mb-4">Жаңа оқу жылы</h1>

      <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-sm text-gray-700 mb-6 space-y-1">
        <p>Сыныптар келесі оқу жылына көшіріледі: 7А → 8А, …, 10А → 11А. Оқушылар жаңа сыныпқа өтеді.</p>
        <p>Ескі сыныптар өз құрамы мен нәтижелерімен мұрағатта сақталады — өткен жылдың есептері өзгермейді.</p>
        <p>11-сыныптар бітіреді: оқушылар түлек болып белгіленеді, жүйеге кіруі өшіріледі, нәтижелері сақталады.</p>
        <p>Жаңа 7-сыныптарды кейін «Сыныптар» бетінде қолмен қосыңыз.</p>
      </div>

      <div className="flex items-center gap-2 mb-4">
        <label htmlFor="from-year" className="text-sm text-gray-600">Қай оқу жылынан:</label>
        <select
          id="from-year"
          value={fromYear}
          onChange={(e) => {
            setFromYear(Number(e.target.value))
            setLastResult(null)
          }}
          className="px-2 py-1 border border-gray-300 rounded-lg text-sm"
        >
          {[currentYear - 1, currentYear].map((y) => (
            <option key={y} value={y}>
              {formatAcademicYear(y)} → {formatAcademicYear(y + 1)}
            </option>
          ))}
        </select>
      </div>

      {lastResult && <TransitionResult result={lastResult} toYear={fromYear + 1} />}

      {alreadyInNextYear > 0 && (
        <p className="text-sm text-gray-500 mb-4">
          {formatAcademicYear(fromYear + 1)} оқу жылының {alreadyInNextYear} сыныбы бұрыннан бар — олар өзгермейді.
        </p>
      )}

      {candidates.length === 0 ? (
        <p className="text-gray-500">{formatAcademicYear(fromYear)} оқу жылының көшірілетін сыныптары жоқ.</p>
      ) : (
        // Remount with fresh defaults when the class list or year changes
        <TransitionForm
          key={`${fromYear}|${candidates.map((c) => c.id).join(',')}`}
          fromYear={fromYear}
          classes={candidates}
          onDone={(result) => {
            setLastResult(result)
            refetch()
          }}
        />
      )}
    </div>
  )
}

function TransitionForm({
  fromYear,
  classes,
  onDone,
}: {
  fromYear: number
  classes: Class[]
  onDone: (result: PromoteAcademicYearResponse) => void
}) {
  const { showSuccess, showError } = useToast()
  const [plans, setPlans] = useState<Record<string, RowPlan>>(() =>
    Object.fromEntries(classes.map((c) => [c.id, defaultPlan(c)]))
  )
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [running, setRunning] = useState(false)

  const setPlan = (id: string, patch: Partial<RowPlan>) =>
    setPlans((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }))

  const count = (action: ClassTransitionAction) => classes.filter((c) => plans[c.id].action === action)
  const graduatingStudents = count('graduate').reduce((n, c) => n + (c.studentIds?.length ?? 0), 0)
  const missingName = classes.some((c) => plans[c.id].action === 'promote' && !plans[c.id].newName.trim())

  const run = async () => {
    setRunning(true)
    try {
      const result = await promoteAcademicYearFn(
        fromYear,
        classes.map((c) => ({
          classId: c.id,
          action: plans[c.id].action,
          ...(plans[c.id].action === 'promote' && { newName: plans[c.id].newName.trim() }),
        }))
      )
      showSuccess('Оқу жылы ауыстырылды')
      setConfirmOpen(false)
      onDone(result)
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Оқу жылын ауыстыру қатесі')
    } finally {
      setRunning(false)
    }
  }

  return (
    <>
      <div className="bg-white rounded-xl shadow-sm overflow-hidden mb-4">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">{formatAcademicYear(fromYear)}</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Оқушылар</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Әрекет</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">{formatAcademicYear(fromYear + 1)}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {classes.map((cls) => {
              const plan = plans[cls.id]
              return (
                <tr key={cls.id}>
                  <td className="px-4 py-3 text-sm font-medium text-gray-900">{cls.name}</td>
                  <td className="px-4 py-3 text-sm text-gray-600">{cls.studentIds?.length ?? 0}</td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`${cls.name}: әрекет`}
                      value={plan.action}
                      onChange={(e) => {
                        const action = e.target.value as ClassTransitionAction
                        setPlan(cls.id, {
                          action,
                          ...(action === 'promote' && !plan.newName && {
                            newName: promotedClassName(cls.name, (cls.classLevel ?? 0) + 1),
                          }),
                        })
                      }}
                      className="px-2 py-1 border border-gray-300 rounded-lg text-sm"
                    >
                      {(Object.keys(ACTION_LABELS) as ClassTransitionAction[]).map((a) => (
                        <option key={a} value={a} disabled={a === 'promote' && !canPromote(cls)}>
                          {ACTION_LABELS[a]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {plan.action === 'promote' ? (
                      <input
                        aria-label={`${cls.name}: жаңа атауы`}
                        value={plan.newName}
                        onChange={(e) => setPlan(cls.id, { newName: e.target.value })}
                        className="w-28 px-2 py-1 border border-gray-300 rounded-lg text-sm"
                      />
                    ) : plan.action === 'graduate' ? (
                      <span className="text-gray-500">Түлектер</span>
                    ) : (
                      <span className="text-orange-600">Оқушылар сыныпсыз қалады</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-gray-600">
          Көшіріледі: {count('promote').length} · Бітіреді: {count('graduate').length} ({graduatingStudents} оқушы)
          {count('archive').length > 0 && ` · Тек мұрағатқа: ${count('archive').length}`}
        </p>
        <Button onClick={() => setConfirmOpen(true)} disabled={missingName}>
          Көшіруді бастау
        </Button>
      </div>

      <Modal isOpen={confirmOpen} onClose={() => !running && setConfirmOpen(false)} title="Оқу жылын ауыстыру керек пе?">
        <div className="text-sm text-gray-600 space-y-2 mb-4">
          <p>
            {formatAcademicYear(fromYear)} → {formatAcademicYear(fromYear + 1)}: {count('promote').length} сынып
            көшіріледі, {count('graduate').length} сынып бітіреді.
          </p>
          {graduatingStudents > 0 && (
            <p>{graduatingStudents} түлектің жүйеге кіруі өшіріледі. Нәтижелері сақталады.</p>
          )}
          <p className="font-medium text-gray-900">Бұл әрекетті болдырмауға болмайды.</p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={running}>Болдырмау</Button>
          <Button onClick={() => void run()} isLoading={running}>Растау</Button>
        </div>
      </Modal>
    </>
  )
}

function TransitionResult({ result, toYear }: { result: PromoteAcademicYearResponse; toYear: number }) {
  return (
    <div className="bg-green-50 border border-green-100 rounded-xl p-4 text-sm text-gray-700 mb-6 space-y-1">
      <p className="font-medium text-green-800">{formatAcademicYear(toYear)} оқу жылы басталды</p>
      <p>Көшірілген сыныптар: {result.promoted} ({result.studentsMoved} оқушы)</p>
      <p>Бітірген сыныптар: {result.graduated} ({result.graduates} түлек, кіруі өшірілді: {result.graduatesDisabled})</p>
      {result.archived > 0 && <p>Тек мұрағатқа: {result.archived} — оқушыларды «Оқушылар» бетінде сыныпқа қосыңыз</p>}
      {result.failedWrites > 0 && (
        <p className="text-orange-700">Жазылмаған жазбалар: {result.failedWrites} (жойылған оқушылар болуы мүмкін)</p>
      )}
    </div>
  )
}
