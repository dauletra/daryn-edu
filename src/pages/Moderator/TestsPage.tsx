import { Link, useNavigate } from 'react-router-dom'
import { formatTestTitle, isBankOpen } from '@/utils/testTitle'
import { useAuth } from '@/hooks/useAuth'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getTestsByBank, setTestPublished, deleteTest, getClasses, getUsers, getCompletedCountsByTest } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { useBank } from '@/context/BankContext'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { Modal } from '@/components/ui/Modal'
import { PageHeader } from '@/components/ui/PageHeader'
import { DataTable } from '@/components/ui/DataTable'
import { ActionMenu } from '@/components/ui/ActionMenu'
import { AssignTestModal } from './AssignTestModal'
import { VariantDistributionModal } from './VariantDistributionModal'
import { classNamesUsing, variantGroupKey, variantGroups, type VariantGroup } from '@/utils/variants'
import { ConfirmModal } from '@/components/ui/ConfirmModal'
import type { Test } from '@/types'
import { useState, useMemo } from 'react'

export function TestsPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { showSuccess, showError } = useToast()
  const { selectedBankId, selectedBank, banks, loading: loadingBanks } = useBank()
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const { data: tests, loading: loadingTests, refetch } = useFirestoreQuery(
    () => selectedBankId ? getTestsByBank(selectedBankId) : Promise.resolve([]),
    [selectedBankId]
  )
  const { data: classes, refetch: refetchClasses } = useFirestoreQuery(() => getClasses())
  // Assigning a test to classes: right after publishing, or from the «not assigned» badge
  const [assignTarget, setAssignTarget] = useState<{ test: Test; justPublished: boolean } | null>(null)
  const [distTarget, setDistTarget] = useState<VariantGroup<Test> | null>(null)
  const { data: moderators } = useFirestoreQuery(() => getUsers('moderator'))

  const myTests = useMemo(() => tests?.filter((t) => t.createdBy === user?.uid) ?? [], [tests, user?.uid])
  const colleagueTests = useMemo(() => tests?.filter((t) => t.createdBy !== user?.uid) ?? [], [tests, user?.uid])

  const getModeratorName = (uid: string) => moderators?.find((m) => m.uid === uid)?.name ?? '—'

  const bankOpen = isBankOpen(selectedBank)

  const isTestAssigned =(testId: string) => classes?.some((cls) => cls.assignedTests?.includes(testId)) ?? false

  // Сколько учеников уже сдали мои опубликованные тесты — счётчик на тест (≈1 read)
  const myPublishedKey = myTests.filter((t) => t.published).map((t) => t.id).join(',')
  const { data: completedByTest } = useFirestoreQuery(
    () => (myPublishedKey ? getCompletedCountsByTest(myPublishedKey.split(',')) : Promise.resolve(new Map<string, number>())),
    [myPublishedKey]
  )
  /** Current classes that have the test, and how many students should take it. */
  const reach = (testId: string) => {
    const assigned = (classes ?? []).filter((c) => !c.archived && c.assignedTests?.includes(testId))
    return { classes: assigned.length, students: assigned.reduce((n, c) => n + (c.studentIds?.length ?? 0), 0) }
  }
  // Варианты одного теста (предмет, параллель, язык) — распределяются по классам вместе
  const groupByKey = new Map(variantGroups(tests ?? []).map((g) => [g.key, g]))
  const variantGroupOf = (test: Test) => {
    const g = groupByKey.get(variantGroupKey(test))
    return g && g.variants.length > 1 ? g : null
  }
  const myDrafts = myTests.filter((t) => !t.published).length
  const myUnassigned = myTests.filter((t) => t.published && !isTestAssigned(t.id)).length
  const myReady = myTests.length - myDrafts - myUnassigned

  // Снятие с публикации прячет тест от учеников — сначала спрашиваем
  const [confirmUnpublish, setConfirmUnpublish] = useState<Test | null>(null)
  const [unpublishing, setUnpublishing] = useState(false)

  const handlePublish = async (testId: string, publish: boolean) => {
    const test = tests?.find((t) => t.id === testId)
    if (!test) return
    try {
      await setTestPublished(test, publish)
      showSuccess(publish ? 'Тест жарияланды' : 'Тест жарияланымнан алынды')
      refetch()
      // Students see the test only once it is assigned to classes: offer that right away
      if (publish && !isTestAssigned(testId)) setAssignTarget({ test: { ...test, published: true }, justPublished: true })
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    }
  }

  const handleDelete = async (testId: string) => {
    try {
      await deleteTest(testId)
      showSuccess('Тест жойылды')
      setConfirmDelete(null)
      refetch()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Жою қатесі')
    }
  }

  if (loadingBanks) return <LoadingSpinner />

  if (banks.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Тест банктары әлі жасалмаған.</p>
        <p className="text-sm text-gray-400 mt-1">Әкімшіге хабарласыңыз.</p>
      </div>
    )
  }

  return (
    <div>
      <ConfirmModal
        isOpen={!!confirmUnpublish}
        title="Жариялаудан алу керек пе?"
        confirmLabel="Жариялаудан алу"
        isLoading={unpublishing}
        onClose={() => setConfirmUnpublish(null)}
        onConfirm={async () => {
          if (!confirmUnpublish) return
          setUnpublishing(true)
          await handlePublish(confirmUnpublish.id, false)
          setUnpublishing(false)
          setConfirmUnpublish(null)
        }}
      >
        <p>«{confirmUnpublish ? formatTestTitle(confirmUnpublish) : ''}» оқушылардан жасырылады: оны жаңадан бастау мүмкін болмайды. Бастаған оқушылар аяқтай алады, нәтижелер сақталады.</p>
      </ConfirmModal>
      <PageHeader
        title="Тесттер"
        actions={selectedBankId && bankOpen && (
          <Link to={`/moderator/tests/new?bankId=${selectedBankId}`}>
            <Button>Тест жасау</Button>
          </Link>
        )}
      />

      {selectedBankId && (
        <>
          {selectedBank && (
            <div className="bg-white rounded-xl shadow-sm p-4 mb-6 grid grid-cols-2 gap-4 sm:flex sm:items-center sm:gap-6">
              <div className="col-span-2 min-w-0">
                <div className="text-xs text-gray-400 uppercase tracking-wide mb-1">Тест банкі</div>
                <div className="font-semibold text-gray-900 break-words">{selectedBank.name}</div>
              </div>
              <div className="hidden sm:block h-8 w-px bg-gray-200" />
              <div>
                <div className="text-xs text-gray-400 uppercase tracking-wide mb-1">Тоқсан</div>
                <div className="font-semibold text-gray-900">{selectedBank.quarter}</div>
              </div>
              <div className="hidden sm:block h-8 w-px bg-gray-200" />
              <div>
                <div className="text-xs text-gray-400 uppercase tracking-wide mb-1">Оқу жылы</div>
                <div className="font-semibold text-gray-900">{selectedBank.academicYear}-{selectedBank.academicYear + 1}</div>
              </div>
              <div className="hidden sm:block h-8 w-px bg-gray-200" />
              <div>
                <div className="text-xs text-gray-400 uppercase tracking-wide mb-1">Барлық тесттер</div>
                <div className="font-semibold text-gray-900">{tests?.length ?? 0}</div>
              </div>
            </div>
          )}

          {selectedBank && !bankOpen && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-6 text-sm text-amber-800">
              🔒 Бұл банк әкімші тарапынан жабылған: тесттерді тек қарауға болады.
              Өзгерту қажет болса, әкімшіге хабарласыңыз.
            </div>
          )}

          {loadingTests ? (
            <LoadingSpinner />
          ) : (
            <div className="flex flex-col gap-8">
              <section>
                <h2 className="text-base font-semibold text-gray-700 mb-3">
                  Менің тесттерім <span className="text-gray-400 font-normal">({myTests.length})</span>
                </h2>
                {/* Что с моими тестами в этом тоқсане: сразу видно, что ещё не дошло до учеников */}
                {myTests.length > 0 && classes && (
                  <div className="flex flex-wrap gap-2 mb-3 text-sm">
                    <span className={`rounded-lg px-3 py-1.5 ${myDrafts ? 'bg-amber-50 text-amber-800' : 'bg-gray-50 text-gray-500'}`}>
                      Жоба: <strong>{myDrafts}</strong>
                    </span>
                    <span className={`rounded-lg px-3 py-1.5 ${myUnassigned ? 'bg-red-50 text-red-700' : 'bg-gray-50 text-gray-500'}`}>
                      Сыныпқа тағайындалмаған: <strong>{myUnassigned}</strong>
                    </span>
                    <span className="rounded-lg px-3 py-1.5 bg-green-50 text-green-800">
                      Оқушыларға қолжетімді: <strong>{myReady}</strong>
                    </span>
                  </div>
                )}
                {myTests.length === 0 ? (
                  <p className="text-gray-400 text-sm">Бұл банкте тесттеріңіз жоқ</p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {myTests.map((test) => (
                      <div key={test.id} className="bg-white rounded-xl shadow-sm p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="font-medium text-gray-900 break-words">{formatTestTitle(test)}</h3>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-gray-400">
                              <span>Оқушыға арналған сұрақтар: {test.questionCount}</span>
                              <span>Уақыт: {test.timeLimit} мин</span>
                              {test.published && classes && reach(test.id).classes > 0 && (
                                <span className="text-gray-600">
                                  {classNamesUsing(test.id, classes)} · тапсырды:{' '}
                                  <strong className="font-medium">
                                    {completedByTest?.get(test.id) ?? '…'} / {reach(test.id).students}
                                  </strong>
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-2">
                              <Badge variant={test.published ? 'success' : 'warning'}>
                                {test.published ? 'Жарияланған' : 'Жоба'}
                              </Badge>
                              {test.published && !isTestAssigned(test.id) && (
                                <button
                                  type="button"
                                  onClick={() => setAssignTarget({ test, justPublished: false })}
                                  disabled={!classes || !selectedBank}
                                  className="cursor-pointer rounded-sm py-1 pointer-coarse:py-2 -my-1 pointer-coarse:-my-2"
                                  title="Сыныптарға тағайындау"
                                >
                                  <Badge variant="danger">Ешбір сыныпқа тағайындалмаған · Тағайындау →</Badge>
                                </button>
                              )}
                              {variantGroupOf(test) && classes && selectedBank && (
                                <button
                                  type="button"
                                  onClick={() => setDistTarget(variantGroupOf(test))}
                                  className="py-1 pointer-coarse:py-2 -my-1 pointer-coarse:-my-2 text-xs text-blue-600 hover:text-blue-800 cursor-pointer"
                                >
                                  Нұсқаларды бөлу ({variantGroupOf(test)!.variants.length}) →
                                </button>
                              )}
                            </div>
                          </div>
                          {/* Телефон: все действия в меню «⋯» */}
                          <div className="sm:hidden -mr-2 -mt-2">
                            <ActionMenu
                              title={formatTestTitle(test)}
                              items={[
                                bankOpen && { label: test.published ? 'Параметрлер' : 'Өңдеу', to: `/moderator/tests/${test.id}/edit` },
                                (!bankOpen || test.published) && { label: 'Қарау', to: `/moderator/tests/${test.id}/view` },
                                { label: 'Нәтижелер', to: `/moderator/tests/${test.id}/results` },
                                test.published && !!classes && !!selectedBank && { label: 'Сыныптарға тағайындау', onClick: () => setAssignTarget({ test, justPublished: false }) },
                                !!variantGroupOf(test) && !!classes && !!selectedBank && { label: 'Нұсқаларды бөлу', onClick: () => setDistTarget(variantGroupOf(test)) },
                                bankOpen && test.published && { label: 'Жариялаудан алу', onClick: () => setConfirmUnpublish(test) },
                                bankOpen && !test.published && { label: 'Жариялау', onClick: () => void handlePublish(test.id, true) },
                                bankOpen && !test.published && { label: 'Жою', variant: 'danger', onClick: () => setConfirmDelete(test.id) },
                              ]}
                            />
                          </div>
                          <div className="hidden sm:flex items-center gap-2 flex-wrap justify-end">
                            {!bankOpen ? (
                              <Link to={`/moderator/tests/${test.id}/view`}>
                                <Button variant="secondary" className="text-xs">Қарау</Button>
                              </Link>
                            ) : (
                              <>
                                <Link to={`/moderator/tests/${test.id}/edit`}>
                                  <Button variant="secondary" className="text-xs">
                                    {test.published ? 'Параметрлер' : 'Өңдеу'}
                                  </Button>
                                </Link>
                                {test.published ? (
                                  <>
                                    <Button variant="secondary" className="text-xs" onClick={() => setConfirmUnpublish(test)}>
                                      Жариялаудан алу
                                    </Button>
                                    <Link to={`/moderator/tests/${test.id}/view`}>
                                      <Button variant="secondary" className="text-xs">Қарау</Button>
                                    </Link>
                                  </>
                                ) : (
                                  <Button variant="secondary" className="text-xs" onClick={() => void handlePublish(test.id, true)}>
                                    Жариялау
                                  </Button>
                                )}
                              </>
                            )}
                            <Link to={`/moderator/tests/${test.id}/results`}>
                              <Button variant="secondary" className="text-xs">Нәтижелер</Button>
                            </Link>
                            {bankOpen && !test.published && (
                              <Button variant="danger" className="text-xs" onClick={() => setConfirmDelete(test.id)}>
                                Жою
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <h2 className="text-base font-semibold text-gray-700 mb-3">
                  Әріптестердің тесттері <span className="text-gray-400 font-normal">({colleagueTests.length})</span>
                </h2>
                {colleagueTests.length === 0 ? (
                  <p className="text-gray-400 text-sm">Бұл банкте басқа модераторлардың тесттері жоқ</p>
                ) : (
                  <DataTable
                    rows={colleagueTests}
                    rowKey={(test) => test.id}
                    onRowClick={(test) => navigate(`/moderator/tests/${test.id}/view`)}
                    columns={[
                      { key: 'title', header: 'Атауы', cell: (test) => formatTestTitle(test), primary: true, className: 'text-gray-900' },
                      { key: 'subject', header: 'Пән', cell: (test) => test.subject, className: 'text-gray-500' },
                      { key: 'author', header: 'Автор', cell: (test) => getModeratorName(test.createdBy), className: 'text-gray-500' },
                      {
                        key: 'status',
                        header: 'Мәртебе',
                        cell: (test) => (
                          <Badge variant={test.published ? 'success' : 'warning'}>
                            {test.published ? 'Жарияланған' : 'Жоба'}
                          </Badge>
                        ),
                      },
                      {
                        key: 'actions',
                        header: 'Әрекеттер',
                        hideOnMobile: true,
                        cell: (test) => (
                          <Link
                            to={`/moderator/tests/${test.id}/view`}
                            className="text-sm text-blue-600 hover:text-blue-800"
                          >
                            Қарау
                          </Link>
                        ),
                      },
                    ]}
                  />
                )}
              </section>
            </div>
          )}
        </>
      )}

      {distTarget && selectedBank && classes && (
        <VariantDistributionModal
          key={distTarget.key}
          group={distTarget}
          bank={selectedBank}
          classes={classes}
          onClose={() => setDistTarget(null)}
          onSaved={() => { setDistTarget(null); refetchClasses() }}
        />
      )}

      {assignTarget && selectedBank && classes && (
        <AssignTestModal
          key={assignTarget.test.id}
          test={assignTarget.test}
          bank={selectedBank}
          classes={classes}
          bankTests={tests ?? undefined}
          justPublished={assignTarget.justPublished}
          onClose={() => setAssignTarget(null)}
          onAssigned={() => {
            setAssignTarget(null)
            refetchClasses()
          }}
        />
      )}

      <Modal isOpen={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="Тестті жою керек пе?">
        <p className="text-sm text-gray-600 mb-4">Бұл әрекетті болдырмауға болмайды. Тесттің барлық сұрақтары жойылады.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(null)}>Болдырмау</Button>
          <Button variant="danger" onClick={() => confirmDelete && void handleDelete(confirmDelete)}>Жою</Button>
        </div>
      </Modal>
    </div>
  )
}
