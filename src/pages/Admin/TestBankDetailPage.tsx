import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import {
  getTestBank, getTestBanks, getTestsByBank, getUsers, setTestPublished, deleteTest, updateTestBank,
  getClasses, setActiveBankForClasses,
} from '@/services/db'
import { useBank } from '@/context/BankContext'
import { useToast } from '@/context/ToastContext'
import { formatTestTitle, formatBankTitle, isBankOpen } from '@/utils/testTitle'
import { toDate, formatDate, formatDateTime } from '@/utils/date'
import { classesForBank } from '@/utils/academicYear'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { ConfirmModal } from '@/components/ui/ConfirmModal'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { ActionMenu } from '@/components/ui/ActionMenu'
import type { Test } from '@/types'
import { CopyTestsModal } from './CopyTestsModal'
import { VariantDistributionModal } from '@/pages/Moderator/VariantDistributionModal'
import { variantGroupKey, variantGroups, type VariantGroup } from '@/utils/variants'

type GroupBy = 'none' | 'class' | 'subject'

const GROUP_OPTIONS: { value: GroupBy; label: string }[] = [
  { value: 'none', label: 'Топтамау' },
  { value: 'class', label: 'Сынып бойынша' },
  { value: 'subject', label: 'Пән бойынша' },
]

interface TestGroup {
  key: string
  label: string
  tests: Test[]
}

function groupTests(tests: Test[], groupBy: GroupBy): TestGroup[] {
  if (groupBy === 'none') return [{ key: 'all', label: '', tests }]

  const map = new Map<string, Test[]>()
  for (const test of tests) {
    const key = groupBy === 'class' ? String(test.classLevel) : test.subject || '—'
    const list = map.get(key)
    if (list) list.push(test)
    else map.set(key, [test])
  }

  const groups = [...map.entries()].map(([key, list]) => ({
    key,
    label: groupBy === 'class' ? `${key} сынып` : key,
    tests: [...list].sort((a, b) => formatTestTitle(a).localeCompare(formatTestTitle(b), 'kk')),
  }))

  return groupBy === 'class'
    ? groups.sort((a, b) => Number(a.key) - Number(b.key))
    : groups.sort((a, b) => a.key.localeCompare(b.key, 'kk'))
}

export function TestBankDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { showSuccess, showError } = useToast()
  const { refetchBanks } = useBank()
  const { data: bank, loading: loadingBank, refetch: refetchBank } = useFirestoreQuery(
    () => getTestBank(id!),
    [id]
  )
  const { data: tests, loading: loadingTests, refetch } = useFirestoreQuery(
    () => getTestsByBank(id!),
    [id]
  )
  const { data: moderators, loading: loadingModerators } = useFirestoreQuery(() => getUsers('moderator'))
  const { data: banks, loading: loadingBanks } = useFirestoreQuery(() => getTestBanks())
  // Классы — для «Оқушыларға белсенді ету»: страницу не блокируют, блок появится после загрузки
  const { data: classes, refetch: refetchClasses } = useFirestoreQuery(() => getClasses())

  // Making the bank active for students: class ids to switch
  const [activateIds, setActivateIds] = useState<Set<string> | null>(null)
  const [activating, setActivating] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [confirmUnpublish, setConfirmUnpublish] = useState<Test | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [copyTests, setCopyTests] = useState<Test[]>([])
  const [distTarget, setDistTarget] = useState<VariantGroup<Test> | null>(null)
  const [groupBy, setGroupBy] = useState<GroupBy>('none')

  if (loadingBank || loadingTests || loadingModerators || loadingBanks) return <LoadingSpinner />

  if (!bank) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Тест банкі табылмады</p>
        <Link to="/admin/test-banks">
          <Button variant="secondary" className="mt-4">Банктерге оралу</Button>
        </Link>
      </div>
    )
  }

  const getCreatorName = (uid: string) => {
    const mod = moderators?.find((m) => m.uid === uid)
    return mod?.name ?? '—'
  }

  // Students see only tests of their class's active bank (getAssignedTests), so every
  // current class of the year has to be switched at the start of a quarter
  const bankClasses = classes ? classesForBank(classes, bank.academicYear) : []
  const activeCount = bankClasses.filter((c) => c.activeBankId === bank.id).length
  // Варианты одного теста (предмет, параллель, язык): «Нұсқалар» — у групп из 2+ вариантов
  const groupByKey = new Map(variantGroups(tests ?? []).map((g) => [g.key, g]))
  const variantGroupOf = (test: Test) => {
    const g = groupByKey.get(variantGroupKey(test))
    return g && g.variants.length > 1 ? g : null
  }
  const getBankTitle = (bankId?: string) => {
    const b = bankId ? banks?.find((x) => x.id === bankId) : undefined
    return b ? formatBankTitle(b) : null
  }

  const openActivate = () => {
    setActivateIds(new Set(bankClasses.filter((c) => c.activeBankId !== bank.id).map((c) => c.id)))
  }

  const toggleActivate = (classId: string) => {
    setActivateIds((prev) => {
      const next = new Set(prev)
      if (next.has(classId)) next.delete(classId)
      else next.add(classId)
      return next
    })
  }

  const handleActivate = async () => {
    if (!activateIds || activateIds.size === 0) return
    setActivating(true)
    try {
      await setActiveBankForClasses([...activateIds], bank.id)
      showSuccess(`${activateIds.size} сыныпта белсенді банк ауыстырылды`)
      setActivateIds(null)
      refetchClasses()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    } finally {
      setActivating(false)
    }
  }

  // Снятие с публикации прячет тест от учеников — сначала спрашиваем
  const requestPublishToggle = (test: Test) => {
    if (test.published) setConfirmUnpublish(test)
    else void handlePublishToggle(test)
  }

  const handlePublishToggle = async (test: Test) => {
    setSubmitting(true)
    try {
      await setTestPublished(test, !test.published)
      showSuccess(test.published ? 'Тест жарияланымнан алынды' : 'Тест жарияланды')
      refetch()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleLock = async () => {
    setSubmitting(true)
    try {
      const locked = isBankOpen(bank)
      await updateTestBank(bank.id, { locked })
      showSuccess(locked ? 'Банк модераторлар үшін жабылды' : 'Банк модераторлар үшін ашылды')
      refetchBank()
      // Keep the header picker and moderators' default in sync
      void refetchBanks()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteConfirm = async () => {
    if (!confirmDelete) return
    setSubmitting(true)
    try {
      await deleteTest(confirmDelete.id)
      showSuccess('Тест жойылды')
      setConfirmDelete(null)
      refetch()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Жою қатесі')
    } finally {
      setSubmitting(false)
    }
  }

  const toggleSelected = (testId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(testId)) next.delete(testId)
      else next.add(testId)
      return next
    })
  }

  const allSelected = !!tests && tests.length > 0 && tests.every((t) => selectedIds.has(t.id))
  const toggleAll = () => {
    setSelectedIds(allSelected ? new Set() : new Set(tests?.map((t) => t.id)))
  }
  const selectedTests = tests?.filter((t) => selectedIds.has(t.id)) ?? []

  const toggleGroup = (groupTestsList: Test[]) => {
    const groupSelected = groupTestsList.every((t) => selectedIds.has(t.id))
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const t of groupTestsList) {
        if (groupSelected) next.delete(t.id)
        else next.add(t.id)
      }
      return next
    })
  }

  const groups = groupTests(tests ?? [], groupBy)

  const publishedCount = tests?.filter((t) => t.published).length ?? 0
  const draftCount = (tests?.length ?? 0) - publishedCount

  return (
    <div>
      <ConfirmModal
        isOpen={!!confirmUnpublish}
        title="Жариялаудан алу керек пе?"
        confirmLabel="Жариялаудан алу"
        isLoading={submitting}
        onClose={() => setConfirmUnpublish(null)}
        onConfirm={() => { const t = confirmUnpublish; setConfirmUnpublish(null); if (t) void handlePublishToggle(t) }}
      >
        <p>«{confirmUnpublish ? formatTestTitle(confirmUnpublish) : ''}» оқушылардан жасырылады: оны жаңадан бастау мүмкін болмайды. Бастаған оқушылар аяқтай алады, нәтижелер сақталады.</p>
      </ConfirmModal>
      <PageHeader
        back={{ to: '/admin/test-banks', label: 'Тест банктары' }}
        title={formatBankTitle(bank)}
        subtitle={
          <Badge variant={isBankOpen(bank) ? 'success' : 'danger'}>
            {isBankOpen(bank) ? 'Модераторларға ашық' : '🔒 Жабық'}
          </Badge>
        }
        actions={
          <Button
            variant="secondary"
            className="text-xs"
            disabled={submitting}
            onClick={() => void handleToggleLock()}
          >
            <span className="sm:hidden">{isBankOpen(bank) ? 'Жабу' : 'Ашу'}</span>
            <span className="hidden sm:inline">
              {isBankOpen(bank) ? 'Модераторлар үшін жабу' : 'Модераторларға ашу'}
            </span>
          </Button>
        }
      />

      {/* Три компактные плитки помещаются в ряд даже на телефоне */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-6">
        <div className="bg-white rounded-lg p-3 shadow-sm">
          <div className="text-2xl font-bold text-gray-900">{tests?.length ?? 0}</div>
          <div className="text-xs text-gray-500">Барлық тесттер</div>
        </div>
        <div className="bg-white rounded-lg p-3 shadow-sm">
          <div className="text-2xl font-bold text-green-600">{publishedCount}</div>
          <div className="text-xs text-gray-500">Жарияланған</div>
        </div>
        <div className="bg-white rounded-lg p-3 shadow-sm">
          <div className="text-2xl font-bold text-yellow-600">{draftCount}</div>
          <div className="text-xs text-gray-500">Жобалар</div>
        </div>
      </div>

      {/* Банк для оқушылар: у каждого класса свой activeBankId — переключаем сразу все */}
      {bankClasses.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm p-4 mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-sm">
            <p className="font-medium text-gray-900">
              Оқушыларға белсенді: {activeCount} / {bankClasses.length} сынып
            </p>
            <p className="text-gray-500">
              {activeCount === bankClasses.length
                ? 'Барлық сыныптардың оқушылары осы банктің тесттерін көреді.'
                : 'Оқушылар тек өз сыныбының белсенді банкіндегі тесттерді көреді.'}
            </p>
          </div>
          {activeCount < bankClasses.length && (
            <Button className="w-full sm:w-auto shrink-0" onClick={openActivate}>
              Сыныптарға белсенді ету
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex w-full sm:w-auto rounded-lg bg-gray-100 p-0.5" role="group" aria-label="Топтау">
          {GROUP_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setGroupBy(opt.value)}
              aria-pressed={groupBy === opt.value}
              className={`flex-1 sm:flex-none px-3 py-1 pointer-coarse:py-2 text-sm rounded-md cursor-pointer ${
                groupBy === opt.value
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {selectedTests.length > 0 && (
          <Button onClick={() => setCopyTests(selectedTests)} className="w-full sm:w-auto">
            Басқа банкке көшіру ({selectedTests.length})
          </Button>
        )}
      </div>

      {tests && tests.length > 0 && (
        // Телефон: карточки с группами и выбором; таблица — с md
        <div className="md:hidden flex flex-col gap-2">
          <label className="flex items-center gap-3 px-1 py-2 text-sm text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleAll}
              className="size-5 cursor-pointer"
            />
            Барлығын таңдау
          </label>
          {groups.map((group) => (
            <section key={`m-${group.key}`} className="flex flex-col gap-2">
              {groupBy !== 'none' && (
                <label className="flex items-center gap-3 px-1 pt-2 text-sm font-semibold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={group.tests.every((t) => selectedIds.has(t.id))}
                    onChange={() => toggleGroup(group.tests)}
                    aria-label={`${group.label} тобын таңдау`}
                    className="size-5 cursor-pointer"
                  />
                  {group.label}
                  <span className="font-normal text-gray-500">({group.tests.length})</span>
                </label>
              )}
              {group.tests.map((test) => {
                const created = toDate(test.createdAt)
                return (
                  <div
                    key={test.id}
                    className={`flex items-start gap-3 rounded-xl p-3 shadow-sm ${selectedIds.has(test.id) ? 'bg-blue-50' : 'bg-white'}`}
                  >
                    <label className="-m-1 p-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(test.id)}
                        onChange={() => toggleSelected(test.id)}
                        aria-label="Тестті таңдау"
                        className="size-5 cursor-pointer"
                      />
                    </label>
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/admin/tests/${test.id}/view`}
                        className="font-medium text-gray-900 break-words hover:text-blue-600"
                      >
                        {formatTestTitle(test)}
                      </Link>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500">
                        <span>{test.subject}</span>
                        <span>{getCreatorName(test.createdBy)}</span>
                        <span>{test.questionCount} сұрақ</span>
                        {created && <span>{formatDate(created)}</span>}
                      </div>
                      <div className="mt-2">
                        <Badge variant={test.published ? 'success' : 'warning'}>
                          {test.published ? 'Жарияланған' : 'Жоба'}
                        </Badge>
                      </div>
                    </div>
                    <div className="-my-1 -mr-1">
                      <ActionMenu
                        title={formatTestTitle(test)}
                        items={[
                          { label: 'Қарау', to: `/admin/tests/${test.id}/view` },
                          { label: 'Басқа банкке көшіру', onClick: () => setCopyTests([test]) },
                          !!variantGroupOf(test) && !!classes && { label: 'Нұсқаларды бөлу', onClick: () => setDistTarget(variantGroupOf(test)) },
                          {
                            label: test.published ? 'Жариялаудан алу' : 'Жариялау',
                            disabled: submitting,
                            onClick: () => requestPublishToggle(test),
                          },
                          {
                            label: 'Жою',
                            variant: 'danger',
                            disabled: submitting,
                            onClick: () => setConfirmDelete({ id: test.id, title: formatTestTitle(test) }),
                          },
                        ]}
                      />
                    </div>
                  </div>
                )
              })}
            </section>
          ))}
        </div>
      )}

      {tests && tests.length > 0 ? (
        <div className="hidden md:block bg-white rounded-xl shadow-sm overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label="Барлығын таңдау"
                    className="cursor-pointer"
                  />
                </th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Атауы</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Пән</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Автор</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Сұрақтар</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Жасалған күні</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Мәртебе</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Әрекеттер</th>
              </tr>
            </thead>
            {groups.map((group) => (
            <tbody key={group.key} className="divide-y divide-gray-100">
              {groupBy !== 'none' && (
                <tr className="bg-blue-50/60">
                  <td className="px-4 py-2">
                    <input
                      type="checkbox"
                      checked={group.tests.every((t) => selectedIds.has(t.id))}
                      onChange={() => toggleGroup(group.tests)}
                      aria-label={`${group.label} тобын таңдау`}
                      className="cursor-pointer"
                    />
                  </td>
                  <td colSpan={7} className="px-4 py-2 text-sm font-semibold text-gray-700">
                    {group.label}
                    <span className="ml-2 font-normal text-gray-500">({group.tests.length})</span>
                  </td>
                </tr>
              )}
              {group.tests.map((test) => (
                <tr key={test.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(test.id)}
                      onChange={() => toggleSelected(test.id)}
                      aria-label="Тестті таңдау"
                      className="cursor-pointer"
                    />
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-900 min-w-48">{formatTestTitle(test)}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{test.subject}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{getCreatorName(test.createdBy)}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{test.questionCount}</td>
                  <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">
                    {(() => {
                      const created = toDate(test.createdAt)
                      return created ? <span title={formatDateTime(created)}>{formatDate(created)}</span> : '—'
                    })()}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={test.published ? 'success' : 'warning'}>
                      {test.published ? 'Жарияланған' : 'Жоба'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Link
                        to={`/admin/tests/${test.id}/view`}
                        className="text-sm text-blue-600 hover:text-blue-800"
                      >
                        Қарау
                      </Link>
                      <button
                        onClick={() => setCopyTests([test])}
                        className="text-sm text-gray-600 hover:text-gray-800 cursor-pointer"
                      >
                        Көшіру
                      </button>
                      {variantGroupOf(test) && classes && (
                        <button
                          onClick={() => setDistTarget(variantGroupOf(test))}
                          className="text-sm text-blue-600 hover:text-blue-800 cursor-pointer whitespace-nowrap"
                        >
                          Нұсқалар
                        </button>
                      )}
                      <button
                        onClick={() => requestPublishToggle(test)}
                        disabled={submitting}
                        className="text-sm text-indigo-600 hover:text-indigo-800 disabled:opacity-40 cursor-pointer"
                      >
                        {test.published ? 'Жариялаудан алу' : 'Жариялау'}
                      </button>
                      <button
                        onClick={() => setConfirmDelete({ id: test.id, title: formatTestTitle(test) })}
                        disabled={submitting}
                        className="text-sm text-red-600 hover:text-red-800 disabled:opacity-40 cursor-pointer"
                      >
                        Жою
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            ))}
          </table>
        </div>
      ) : (
        <p className="text-gray-500 text-center py-8">Бұл банкте тесттер әлі жоқ</p>
      )}

      <Modal
        isOpen={!!activateIds}
        onClose={() => !activating && setActivateIds(null)}
        title="Банкті оқушыларға белсенді ету"
        footer={
          <>
            <Button variant="secondary" onClick={() => setActivateIds(null)} disabled={activating} className="flex-1 sm:flex-none">
              Болдырмау
            </Button>
            <Button
              onClick={() => void handleActivate()}
              isLoading={activating}
              disabled={!activateIds || activateIds.size === 0}
              className="flex-1 sm:flex-none"
            >
              Белсенді ету ({activateIds?.size ?? 0})
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm text-gray-600">
            Белгіленген сыныптардың оқушылары <strong>{formatBankTitle(bank)}</strong> банкінің тесттерін көреді.
            Бұрынғы банктің тесттері оқушылардан жасырылады, нәтижелері сақталады.
          </p>
          <div className="border border-gray-200 rounded-lg divide-y divide-gray-100">
            {bankClasses.map((cls) => {
              const isActive = cls.activeBankId === bank.id
              const current = getBankTitle(cls.activeBankId)
              return (
                <label
                  key={cls.id}
                  className={`flex items-center gap-3 px-4 py-2.5 pointer-coarse:py-3.5 ${isActive ? '' : 'cursor-pointer hover:bg-gray-50'}`}
                >
                  <input
                    type="checkbox"
                    checked={isActive || !!activateIds?.has(cls.id)}
                    disabled={isActive || activating}
                    onChange={() => toggleActivate(cls.id)}
                    className="size-4 pointer-coarse:size-5 shrink-0 cursor-pointer disabled:cursor-default"
                  />
                  <span className="font-medium text-gray-900 w-14 shrink-0">{cls.name}</span>
                  <span className={`min-w-0 text-xs ${isActive ? 'text-green-700' : 'text-gray-500'}`}>
                    {isActive ? 'Осы банк белсенді' : current ? `Қазір: ${current}` : 'Банк таңдалмаған'}
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      </Modal>

      {distTarget && bank && classes && (
        <VariantDistributionModal
          key={distTarget.key}
          group={distTarget}
          bank={bank}
          classes={classes}
          onClose={() => setDistTarget(null)}
          onSaved={() => { setDistTarget(null); refetchClasses() }}
        />
      )}

      <CopyTestsModal
        tests={copyTests}
        banks={banks ?? []}
        onClose={() => setCopyTests([])}
        onCopied={() => {
          setCopyTests([])
          setSelectedIds(new Set())
        }}
      />

      <Modal isOpen={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="Тестті жою керек пе?">
        <p className="text-sm text-gray-600 mb-4">
          <strong>{confirmDelete?.title}</strong> тесті барлық сұрақтарымен жойылады. Бұл әрекетті болдырмауға болмайды.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(null)}>Болдырмау</Button>
          <Button variant="danger" isLoading={submitting} onClick={() => void handleDeleteConfirm()}>Жою</Button>
        </div>
      </Modal>
    </div>
  )
}
