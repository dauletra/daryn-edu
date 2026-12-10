import { useMemo, useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import {
  getClass, getTestsByIds, getTestsByBank, getUsersByIds, getTestBanks,
  assignTestToClass, removeTestFromClass,
  removeStudentFromClass, createStudentsBulk, deleteClass, updateClass, renameClass,
  getStudentPasswords,
} from '@/services/db'
import { ResetPasswordModal } from '@/pages/shared/ResetPasswordModal'
import { useToast } from '@/context/ToastContext'
import { useAuth } from '@/hooks/useAuth'
import { useBank } from '@/context/BankContext'
import { formatTestTitle } from '@/utils/testTitle'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { ConfirmModal } from '@/components/ui/ConfirmModal'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { DataTable } from '@/components/ui/DataTable'
import { printCredentials } from '@/pages/shared/printCredentials'
import { formatAcademicYear } from '@/utils/academicYear'

export function ClassDetailPage({ backTo, backLabel }: { backTo: string; backLabel: string }) {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { data: cls, loading: loadingClass, refetch } = useFirestoreQuery(
    () => getClass(id!),
    [id]
  )
  const { data: testBanks } = useFirestoreQuery(() => getTestBanks())
  const { showSuccess, showError } = useToast()
  const { selectedBankId, selectedBank: contextBank } = useBank()
  // Только то, что нужно странице: назначенные классу тесты и тесты выбранного банка
  // (для назначения), ученики этого класса — а не все тесты и вся школа.
  const assignedKey = (cls?.assignedTests ?? []).join(',')
  const { data: assignedTestsData } = useFirestoreQuery(
    () => (assignedKey ? getTestsByIds(assignedKey.split(',')) : Promise.resolve([])),
    [assignedKey]
  )
  const { data: selectedBankTests } = useFirestoreQuery(
    () => (selectedBankId ? getTestsByBank(selectedBankId) : Promise.resolve([])),
    [selectedBankId]
  )
  const tests = useMemo(() => {
    if (!assignedTestsData && !selectedBankTests) return null
    const byId = new Map([...(selectedBankTests ?? []), ...(assignedTestsData ?? [])].map((t) => [t.id, t]))
    return [...byId.values()]
  }, [assignedTestsData, selectedBankTests])
  const studentIdsKey = (cls?.studentIds ?? []).join(',')
  const { data: classStudentsData, refetch: refetchStudents } = useFirestoreQuery(
    () => (studentIdsKey ? getUsersByIds(studentIdsKey.split(','), 'student') : Promise.resolve([])),
    [studentIdsKey]
  )

  const [assignModalOpen, setAssignModalOpen] = useState(false)
  const [addStudentsModalOpen, setAddStudentsModalOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Assign test form — checkboxes only (bank comes from context)
  const [selectedTestIds, setSelectedTestIds] = useState<Set<string>>(new Set())

  // Bulk add students
  const [bulkNames, setBulkNames] = useState('')
  const [credentialsModalOpen, setCredentialsModalOpen] = useState(false)
  const [createdStudents, setCreatedStudents] = useState<{ name: string; email: string; password: string }[]>([])
  const [bulkErrors, setBulkErrors] = useState<string[]>([])

  // Active bank
  const [changeBankModalOpen, setChangeBankModalOpen] = useState(false)
  const [newBankId, setNewBankId] = useState('')

  // Rename class
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameValue, setRenameValue] = useState('')

  // Remove student
  const [confirmRemove, setConfirmRemove] = useState<{ studentId: string; studentName: string } | null>(null)
  const [confirmDeleteClass, setConfirmDeleteClass] = useState(false)

  const classStudents = classStudentsData ?? []

  // Stored passwords: admins only (credentials/{uid}); moderators reset instead
  const isAdmin = user?.role === 'admin'
  const classStudentIds = classStudents.map((s) => s.uid).join(',')
  const { data: passwords, refetch: refetchPasswords } = useFirestoreQuery(
    () => (isAdmin && classStudentIds ? getStudentPasswords(classStudentIds.split(',')) : Promise.resolve(new Map<string, string>())),
    [isAdmin, classStudentIds]
  )
  const passwordOf = (s: { uid: string; plainPassword?: string }) =>
    passwords?.get(s.uid) ?? s.plainPassword
  const [resetTarget, setResetTarget] = useState<{ uid: string; name: string; email: string } | null>(null)
  const alreadyAssigned = new Set(cls?.assignedTests ?? [])
  // Past academic year: kept as history for reports, no edits
  const readOnly = !!cls?.archived
  const canDeleteClass =
    !readOnly &&
    (user?.role === 'admin' || (user?.role === 'moderator' && cls?.createdBy === user?.uid))

  // Tests in selected bank (published only, not already assigned)
  // Moderators see only their own tests; admin sees all
  const bankTests = tests
    ?.filter((t) => {
      if (t.testBankId !== selectedBankId || !t.published || alreadyAssigned.has(t.id)) return false
      return true
    })
    ?? []

  // Active bank helpers
  const activeBank = testBanks?.find((b) => b.id === cls?.activeBankId) ?? null
  const activeBankLabel = activeBank
    ? `${activeBank.name} — ${activeBank.quarter} тоқс. ${activeBank.academicYear}-${activeBank.academicYear + 1}`
    : 'Таңдалмаған'

  // Assigned tests filtered by active bank (for display)
  const visibleAssignedTestIds = cls?.activeBankId
    ? (cls.assignedTests ?? []).filter((testId) => {
        const t = tests?.find((x) => x.id === testId)
        return t?.testBankId === cls.activeBankId
      })
    : (cls?.assignedTests ?? [])

  const handleChangeBank = async () => {
    if (!cls || !newBankId) return
    setSubmitting(true)
    try {
      await updateClass(cls.id, { activeBankId: newBankId })
      showSuccess('Белсенді банк жаңартылды')
      setChangeBankModalOpen(false)
      setNewBankId('')
      refetch()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = renameValue.trim()
    if (!cls || !name) return
    setSubmitting(true)
    try {
      await renameClass(cls.id, name)
      showSuccess('Сынып атауы өзгертілді')
      setRenameOpen(false)
      refetch()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    } finally {
      setSubmitting(false)
    }
  }

  const getTestTitle = (testId: string) => {
    const t = tests?.find((x) => x.id === testId)
    return t ? formatTestTitle(t) : testId
  }

  const toggleTestSelection = (testId: string) => {
    setSelectedTestIds((prev) => {
      const next = new Set(prev)
      if (next.has(testId)) {
        next.delete(testId)
      } else {
        next.add(testId)
      }
      return next
    })
  }

  const handleAssignTests = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cls || selectedTestIds.size === 0) return
    setSubmitting(true)
    try {
      for (const testId of selectedTestIds) {
        await assignTestToClass(cls.id, testId)
      }
      showSuccess(`${selectedTestIds.size} тест тағайындалды`)
      setAssignModalOpen(false)
      setSelectedTestIds(new Set())
      refetch()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Тағайындау қатесі')
    } finally {
      setSubmitting(false)
    }
  }

  // Тест пропадёт у учеников класса — сначала спрашиваем
  const [confirmRemoveTest, setConfirmRemoveTest] = useState<string | null>(null)

  const handleRemoveTest = async (testId: string) => {
    if (!cls) return
    setSubmitting(true)
    try {
      await removeTestFromClass(cls.id, testId)
      showSuccess('Тест сыныптан алынды')
      refetch()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Жою қатесі')
    } finally {
      setSubmitting(false)
    }
  }

  const handleBulkAddStudents = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cls) return
    const names = bulkNames.split('\n').map((n) => n.trim()).filter(Boolean)
    if (names.length === 0) {
      showError('Кем дегенде бір оқушыны енгізіңіз')
      return
    }
    setSubmitting(true)
    try {
      const result = await createStudentsBulk(names, cls.id)
      setCreatedStudents(result.created)
      setBulkErrors(result.errors)
      if (result.created.length > 0) {
        showSuccess(`${result.created.length} оқушы қосылды`)
      }
      if (result.skipped.length > 0) {
        setBulkErrors((prev) => [
          ...prev,
          ...result.skipped.map((n) => `${n}: бұл сыныпта бар`),
        ])
      }
      if (result.errors.length > 0) {
        showError(`Қателер: ${result.errors.length}`)
      }
      setAddStudentsModalOpen(false)
      setBulkNames('')
      setCredentialsModalOpen(true)
      refetch()
      refetchStudents()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRemoveStudent = async () => {
    if (!confirmRemove || !cls) return
    try {
      await removeStudentFromClass(cls.id, confirmRemove.studentId)
      showSuccess(`${confirmRemove.studentName} сыныптан шығарылды`)
      setConfirmRemove(null)
      refetch()
      refetchStudents()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Жою қатесі')
    }
  }

  const handleDeleteClass = async () => {
    if (!cls) return
    try {
      await deleteClass(cls.id)
      showSuccess('Сынып жойылды')
      navigate(backTo)
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Жою қатесі')
    }
  }

  const handlePrintCredentials = () => {
    printCredentials(
      cls?.name ?? '',
      classStudents.map((s) => ({ name: s.name, email: s.email, password: isAdmin ? passwordOf(s) : undefined }))
    )
  }

  if (loadingClass) return <LoadingSpinner />

  if (!cls) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Сынып табылмады</p>
        <Link to={backTo}>
          <Button variant="secondary" className="mt-4">{backLabel}</Button>
        </Link>
      </div>
    )
  }

  return (
    <div>
      <ConfirmModal
        isOpen={!!confirmRemoveTest}
        title="Тестті сыныптан алу керек пе?"
        confirmLabel="Сыныптан алу"
        isLoading={submitting}
        onClose={() => setConfirmRemoveTest(null)}
        onConfirm={() => { const id = confirmRemoveTest; setConfirmRemoveTest(null); if (id) void handleRemoveTest(id) }}
      >
        <p>«{confirmRemoveTest ? getTestTitle(confirmRemoveTest) : ''}» {cls?.name} сыныбының оқушыларынан жасырылады. Жиналған нәтижелер сақталады.</p>
      </ConfirmModal>
      <PageHeader
        back={{ to: backTo, label: backLabel }}
        title={cls.name}
        menuItems={[
          !readOnly && {
            label: 'Атауын өзгерту',
            onClick: () => { setRenameValue(cls.name); setRenameOpen(true) },
          },
          canDeleteClass && {
            label: 'Сыныпты жою',
            variant: 'danger',
            onClick: () => setConfirmDeleteClass(true),
          },
        ]}
      />

      <Modal isOpen={renameOpen} onClose={() => setRenameOpen(false)} title="Сынып атауын өзгерту">
        <form onSubmit={handleRename} className="flex flex-col gap-4">
          <Input
            id="class-rename"
            label="Жаңа атауы"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            maxLength={50}
            placeholder="11Б"
          />
          <p className="text-xs text-gray-500">
            Тек ағымдағы сыныптың атауы өзгереді. Өткен жылдардың есептері мұрағаттағы атаумен қалады.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setRenameOpen(false)}>Болдырмау</Button>
            <Button type="submit" isLoading={submitting} disabled={!renameValue.trim() || renameValue.trim() === cls.name}>
              Сақтау
            </Button>
          </div>
        </form>
      </Modal>

      {(readOnly || cls.previousClassId) && (
        <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 mb-6 text-sm text-gray-600 flex flex-wrap items-center gap-x-4 gap-y-1">
          {readOnly && (
            <span>
              Мұрағаттағы сынып
              {cls.academicYear !== undefined && ` · ${formatAcademicYear(cls.academicYear)} оқу жылы`} · тек қарау
            </span>
          )}
          {cls.previousClassId && (
            <Link to={`${backTo}/${cls.previousClassId}`} className="text-blue-600 hover:text-blue-800">
              Өткен оқу жылындағы сынып →
            </Link>
          )}
        </div>
      )}

      {/* Students Section */}
      <div className="bg-white rounded-xl shadow-sm p-4 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-4">
          <h2 className="text-lg font-semibold text-gray-900">
            Оқушылар <Badge variant="info">{classStudents.length}</Badge>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {classStudents.length > 0 && (
              <Button
                variant="secondary"
                className="text-xs"
                onClick={handlePrintCredentials}
              >
                <span className="sm:hidden">Басып шығару</span>
                <span className="hidden sm:inline">Кіру деректерін басып шығару</span>
              </Button>
            )}
            {!readOnly && (
              <Button
                variant="secondary"
                className="text-xs"
                onClick={() => setAddStudentsModalOpen(true)}
              >
                Оқушы қосу
              </Button>
            )}
          </div>
        </div>

        {classStudents.length > 0 ? (
          // < md — карточки, ≥ md — таблица с горизонтальной прокруткой
          <DataTable
            rows={classStudents.map((s, index) => ({ s, index }))}
            rowKey={({ s }) => s.uid}
            columns={[
              { key: 'index', header: '#', cell: ({ index }) => index + 1, hideOnMobile: true, className: 'w-10 text-gray-400' },
              { key: 'name', header: 'Аты-жөні', cell: ({ s }) => s.name, primary: true, className: 'text-gray-900' },
              { key: 'email', header: 'Email', cell: ({ s }) => s.email, className: 'font-mono text-xs text-gray-500 break-all' },
              ...(isAdmin
                ? [{ key: 'password', header: 'Құпиясөз', cell: ({ s }: { s: (typeof classStudents)[number] }) => passwordOf(s) ?? '—', className: 'font-mono text-xs text-gray-500' }]
                : []),
            ]}
            actions={readOnly ? undefined : ({ s }) => [
              {
                label: 'Құпиясөзді жаңарту',
                onClick: () => setResetTarget({ uid: s.uid, name: s.name, email: s.email }),
              },
              {
                label: 'Сыныптан шығару',
                variant: 'danger',
                onClick: () => setConfirmRemove({ studentId: s.uid, studentName: s.name }),
              },
            ]}
          />
        ) : (
          <p className="text-sm text-gray-400">Оқушылар жоқ</p>
        )}
      </div>

      {/* Active Bank Section */}
      {!readOnly && <div className="bg-white rounded-xl shadow-sm p-4 mb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <span className="text-sm font-medium text-gray-700">Оқушыларға арналған белсенді банк: </span>
            <span className="text-sm text-gray-900 break-words">{activeBankLabel}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedBankId && selectedBankId !== cls.activeBankId && contextBank && (
              <Button
                variant="secondary"
                className="text-xs"
                isLoading={submitting}
                onClick={() => void (async () => {
                  setSubmitting(true)
                  try {
                    await updateClass(cls.id, { activeBankId: selectedBankId })
                    showSuccess(`Белсенді банк: ${contextBank.name}`)
                    refetch()
                  } catch (err) {
                    showError(err instanceof Error ? err.message : 'Қате')
                  } finally {
                    setSubmitting(false)
                  }
                })()}
              >
                {/* «Ағымдағы» значило «банк из шапки» — называем его прямо */}
                {contextBank.quarter}-тоқсан банкін қолдану
              </Button>
            )}
            <Button
              variant="secondary"
              className="text-xs"
              onClick={() => { setNewBankId(cls.activeBankId ?? ''); setChangeBankModalOpen(true) }}
            >
              Банкті ауыстыру
            </Button>
          </div>
        </div>
      </div>}

      {/* Assigned Tests Section */}
      <div className="bg-white rounded-xl shadow-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-4">
          <h2 className="text-lg font-semibold text-gray-900">
            Тағайындалған тесттер <Badge variant="success">{visibleAssignedTestIds.length}</Badge>
          </h2>
          {!readOnly && (
            <Button
              variant="secondary"
              className="text-xs"
              onClick={() => setAssignModalOpen(true)}
            >
              Тест тағайындау
            </Button>
          )}
        </div>

        {visibleAssignedTestIds.length > 0 ? (
          <div className="flex flex-col gap-2">
            {visibleAssignedTestIds.map((testId) => {
              const testExists = tests?.some((t) => t.id === testId)
              return (
              <div key={testId} className="flex items-center justify-between gap-3 text-sm bg-gray-50 pl-4 pr-2 py-2 rounded-lg">
                <span className={`min-w-0 break-words py-1 ${testExists ? 'text-gray-900' : 'text-red-400 italic'}`}>
                  {testExists ? getTestTitle(testId) : 'Тест жойылды'}
                </span>
                {!readOnly && (
                  <button
                    onClick={() => setConfirmRemoveTest(testId)}
                    className="shrink-0 px-2 py-1 pointer-coarse:py-2.5 rounded-md text-red-500 hover:text-red-700 hover:bg-red-50 text-xs cursor-pointer"
                  >
                    Сыныптан алу
                  </button>
                )}
              </div>
              )
            })}
          </div>
        ) : (
          <p className="text-sm text-gray-400">
            {cls.activeBankId ? 'Белсенді банкте тағайындалған тесттер жоқ' : 'Тағайындалған тесттер жоқ'}
          </p>
        )}
      </div>

      {/* Change Active Bank Modal */}
      <Modal isOpen={changeBankModalOpen} onClose={() => setChangeBankModalOpen(false)} title="Белсенді банкті ауыстыру">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-600">
            Банкті ауыстырғаннан кейін оқушылар тек жаңа банктен тесттерді көреді. Ескі тесттер сақталады, бірақ жасырылады.
          </p>
          <select
            value={newBankId}
            onChange={(e) => setNewBankId(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Тест банкін таңдаңыз</option>
            {testBanks?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} — {b.quarter} тоқс. {b.academicYear}-{b.academicYear + 1}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setChangeBankModalOpen(false)}>Болдырмау</Button>
            <Button isLoading={submitting} disabled={!newBankId} onClick={() => void handleChangeBank()}>Сақтау</Button>
          </div>
        </div>
      </Modal>

      {/* Assign Test Modal — Checkboxes from current bank */}
      <Modal
        isOpen={assignModalOpen}
        onClose={() => { setAssignModalOpen(false); setSelectedTestIds(new Set()) }}
        title={`Тесттерді тағайындау — ${cls.name}`}
      >
        <form onSubmit={handleAssignTests} className="flex flex-col gap-4">
          {contextBank && (
            <p className="text-sm text-gray-500">
              Тест банкі: <span className="font-medium text-gray-700">{contextBank.name}</span>
              {' '}· {contextBank.quarter} тоқс. · {contextBank.academicYear}–{contextBank.academicYear + 1}
            </p>
          )}

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-gray-700">Тесттер</label>
            {!selectedBankId ? (
              <p className="text-sm text-gray-400 py-2">Беттің жоғарғы жағынан тест банкін таңдаңыз</p>
            ) : bankTests.length > 0 ? (
              <div className="max-h-[50dvh] sm:max-h-64 overflow-y-auto overscroll-contain border border-gray-200 rounded-lg divide-y divide-gray-100">
                {bankTests.map((t) => (
                  <label
                    key={t.id}
                    className="flex items-center gap-3 px-4 py-3 pointer-coarse:py-3.5 hover:bg-gray-50 active:bg-gray-100 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedTestIds.has(t.id)}
                      onChange={() => toggleTestSelection(t.id)}
                      className="w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5 shrink-0 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-900 break-words sm:truncate">{formatTestTitle(t)}</p>
                      <p className="text-xs text-gray-500">{t.questionCount} сұрақ · {t.timeLimit} мин</p>
                    </div>
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-400 py-2">
                Бұл банкте қолжетімді жарияланған тесттер жоқ (немесе барлығы тағайындалды)
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 mt-2">
            <Button variant="secondary" type="button" onClick={() => { setAssignModalOpen(false); setSelectedTestIds(new Set()) }}>
              Болдырмау
            </Button>
            <Button type="submit" isLoading={submitting} disabled={selectedTestIds.size === 0}>
              Тағайындау ({selectedTestIds.size})
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bulk Add Students Modal */}
      <Modal
        isOpen={addStudentsModalOpen}
        onClose={() => { setAddStudentsModalOpen(false); setBulkNames('') }}
        title={`Оқушы қосу — ${cls.name}`}
      >
        <form onSubmit={handleBulkAddStudents} className="flex flex-col gap-4">
          <div>
            <label className="text-sm font-medium text-gray-700">Оқушылар тізімі</label>
            <p className="text-xs text-gray-400 mb-2">Әр жол — бір оқушы (Тегі Аты)</p>
            <textarea
              value={bulkNames}
              onChange={(e) => setBulkNames(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              rows={8}
              placeholder={"Иванов Петр\nСидорова Мария\nКозлов Андрей"}
            />
          </div>
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="secondary" type="button" onClick={() => { setAddStudentsModalOpen(false); setBulkNames('') }}>Болдырмау</Button>
            <Button type="submit" isLoading={submitting}>Қосу</Button>
          </div>
        </form>
      </Modal>

      {/* Credentials Modal */}
      <Modal
        isOpen={credentialsModalOpen}
        onClose={() => { setCredentialsModalOpen(false); setCreatedStudents([]); setBulkErrors([]) }}
        title="Оқушылардың кіру деректері"
      >
        <div className="flex flex-col gap-4">
          {bulkErrors.length > 0 && (
            <div className="bg-red-50 rounded-lg p-3">
              <p className="text-sm font-medium text-red-700 mb-1">Қателер:</p>
              {bulkErrors.map((err, i) => (
                <p key={i} className="text-xs text-red-600">{err}</p>
              ))}
            </div>
          )}
          {createdStudents.length > 0 && (
            <div>
              <p className="text-sm text-gray-600 mb-2">
                Бұл деректерді сақтап, оқушыларға таратыңыз
                {isAdmin ? ':' : ': құпиясөздер тек қазір көрінеді (кейін — «Құпиясөзді жаңарту»).'}
              </p>
              {/* < sm — карточки (удобно копировать), ≥ sm — таблица с прокруткой */}
              <DataTable
                tableFrom="sm"
                rows={createdStudents.map((s, i) => ({ s, i }))}
                rowKey={({ i }) => String(i)}
                columns={[
                  { key: 'name', header: 'Аты-жөні', cell: ({ s }) => s.name, primary: true, className: 'text-gray-900' },
                  { key: 'email', header: 'Email', cell: ({ s }) => s.email, className: 'font-mono text-xs text-gray-500 select-all' },
                  { key: 'password', header: 'Құпиясөз', cell: ({ s }) => s.password, className: 'font-mono text-xs text-gray-500 select-all' },
                ]}
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            {createdStudents.length > 0 && (
              <Button variant="secondary" onClick={() => printCredentials(cls.name, createdStudents)}>
                Басып шығару
              </Button>
            )}
            <Button onClick={() => { setCredentialsModalOpen(false); setCreatedStudents([]); setBulkErrors([]) }}>Жабу</Button>
          </div>
        </div>
      </Modal>

      <ResetPasswordModal
        student={resetTarget}
        className={cls.name}
        onClose={() => setResetTarget(null)}
        onReset={() => { if (isAdmin) refetchPasswords() }}
      />

      {/* Delete Class Confirmation */}
      <Modal isOpen={confirmDeleteClass} onClose={() => setConfirmDeleteClass(false)} title="Сыныпты жою керек пе?">
        <p className="text-sm text-gray-600 mb-4">
          <strong>{cls.name}</strong> сыныбы жойылады. Сынып оқушылары жойылмайды, бірақ сыныппен байланысын жоғалтады.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDeleteClass(false)}>Болдырмау</Button>
          <Button variant="danger" onClick={handleDeleteClass}>Жою</Button>
        </div>
      </Modal>

      {/* Remove Student Confirmation */}
      <Modal isOpen={!!confirmRemove} onClose={() => setConfirmRemove(null)} title="Оқушыны сыныптан шығару керек пе?">
        <p className="text-sm text-gray-600 mb-4">
          <strong>{confirmRemove?.studentName}</strong> сыныптан шығарылады.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmRemove(null)}>Болдырмау</Button>
          <Button variant="danger" onClick={handleRemoveStudent}>Жою</Button>
        </div>
      </Modal>
    </div>
  )
}
