import { useState, useMemo } from 'react'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getTests, getUsers, getTestBanks, setTestPublished, deleteTest } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { formatTestTitle, formatBankTitle } from '@/utils/testTitle'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { ConfirmModal } from '@/components/ui/ConfirmModal'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { DataTable } from '@/components/ui/DataTable'
import type { Test } from '@/types'
import { CopyTestsModal } from './CopyTestsModal'

export function AdminTestsPage() {
  const { data: tests, loading: loadingTests, refetch } = useFirestoreQuery(() => getTests())
  const { data: moderators, loading: loadingModerators } = useFirestoreQuery(() => getUsers('moderator'))
  const { data: testBanks, loading: loadingBanks } = useFirestoreQuery(() => getTestBanks())
  const { showSuccess, showError } = useToast()

  const [filterBankId, setFilterBankId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [confirmUnpublish, setConfirmUnpublish] = useState<Test | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [copyTests, setCopyTests] = useState<Test[]>([])

  const filteredTests = useMemo(() => {
    if (!tests) return []
    if (!filterBankId) return tests
    return tests.filter((t) => t.testBankId === filterBankId)
  }, [tests, filterBankId])

  if (loadingTests || loadingModerators || loadingBanks) return <LoadingSpinner />

  const getCreatorName = (uid: string) => {
    const mod = moderators?.find((m) => m.uid === uid)
    return mod?.name ?? '—'
  }

  const getBankName = (bankId: string) => {
    const bank = testBanks?.find((b) => b.id === bankId)
    return bank ? formatBankTitle(bank) : '—'
  }

  const toggleSelected = (testId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(testId)) next.delete(testId)
      else next.add(testId)
      return next
    })
  }

  const allSelected = filteredTests.length > 0 && filteredTests.every((t) => selectedIds.has(t.id))
  const toggleAll = () => {
    setSelectedIds(allSelected ? new Set() : new Set(filteredTests.map((t) => t.id)))
  }
  // Only tests visible under the current filter count as selected
  const selectedTests = filteredTests.filter((t) => selectedIds.has(t.id))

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
        title="Тесттер"
        actions={selectedTests.length > 0 && (
          <Button onClick={() => setCopyTests(selectedTests)}>
            <span className="sm:hidden">Көшіру ({selectedTests.length})</span>
            <span className="hidden sm:inline">Басқа банкке көшіру ({selectedTests.length})</span>
          </Button>
        )}
      />

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex min-w-0 flex-1 sm:flex-none items-center gap-2 text-sm text-gray-600">
          Банк:
          <select
            value={filterBankId}
            onChange={(e) => setFilterBankId(e.target.value)}
            className="min-w-0 flex-1 sm:flex-none px-2 py-1 pointer-coarse:py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="">Барлығы</option>
            {testBanks?.map((b) => (
              <option key={b.id} value={b.id}>{formatBankTitle(b)}</option>
            ))}
          </select>
        </label>
        {filteredTests.length > 0 && (
          <label className="md:hidden flex items-center gap-2 py-1 text-sm text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleAll}
              className="size-5 cursor-pointer"
            />
            Барлығын таңдау
          </label>
        )}
      </div>

      <DataTable
        rows={filteredTests}
        rowKey={(test) => test.id}
        rowClassName={(test) => (selectedIds.has(test.id) ? 'bg-blue-50' : '')}
        empty={<p className="text-gray-500">Тесттер әлі жоқ</p>}
        columns={[
          {
            key: 'title',
            primary: true,
            className: 'text-gray-900',
            header: (
              <span className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Барлығын таңдау"
                  className="cursor-pointer"
                />
                Атауы
              </span>
            ),
            cell: (test) => (
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedIds.has(test.id)}
                  onChange={() => toggleSelected(test.id)}
                  aria-label="Тестті таңдау"
                  className="mt-0.5 pointer-coarse:size-5 shrink-0 cursor-pointer"
                />
                <span className="min-w-0">{formatTestTitle(test)}</span>
              </label>
            ),
          },
          { key: 'bank', header: 'Банк', className: 'text-gray-500', cell: (test) => (test.testBankId ? getBankName(test.testBankId) : '—') },
          { key: 'subject', header: 'Пән', className: 'text-gray-500', cell: (test) => test.subject },
          { key: 'author', header: 'Автор', className: 'text-gray-500', cell: (test) => getCreatorName(test.createdBy) },
          { key: 'questions', header: 'Сұрақтар', className: 'text-gray-500', cell: (test) => test.questionCount },
          {
            key: 'status',
            header: 'Мәртебе',
            cell: (test) => (
              <Badge variant={test.published ? 'success' : 'warning'}>
                {test.published ? 'Жарияланған' : 'Жоба'}
              </Badge>
            ),
          },
        ]}
        actions={(test) => [
          { label: 'Қарау', to: `/admin/tests/${test.id}/view` },
          { label: test.published ? 'Параметрлер' : 'Өңдеу', to: `/admin/tests/${test.id}/edit` },
          { label: 'Басқа банкке көшіру', onClick: () => setCopyTests([test]) },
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

      <CopyTestsModal
        tests={copyTests}
        banks={testBanks ?? []}
        onClose={() => setCopyTests([])}
        onCopied={() => {
          setCopyTests([])
          setSelectedIds(new Set())
          refetch()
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
