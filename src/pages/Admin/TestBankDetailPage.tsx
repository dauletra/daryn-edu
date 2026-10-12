import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getTestBank, getTestBanks, getTestsByBank, getUsers, updateTest, deleteTest } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { formatTestTitle } from '@/utils/testTitle'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import type { Test } from '@/types'
import { CopyTestsModal } from './CopyTestsModal'

export function TestBankDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { showSuccess, showError } = useToast()
  const { data: bank, loading: loadingBank } = useFirestoreQuery(
    () => getTestBank(id!),
    [id]
  )
  const { data: tests, loading: loadingTests, refetch } = useFirestoreQuery(
    () => getTestsByBank(id!),
    [id]
  )
  const { data: moderators, loading: loadingModerators } = useFirestoreQuery(() => getUsers('moderator'))
  const { data: banks, loading: loadingBanks } = useFirestoreQuery(() => getTestBanks())

  const [submitting, setSubmitting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [copyTests, setCopyTests] = useState<Test[]>([])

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

  const handlePublishToggle = async (test: Test) => {
    setSubmitting(true)
    try {
      await updateTest(test.id, { published: !test.published })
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

  const publishedCount = tests?.filter((t) => t.published).length ?? 0
  const draftCount = (tests?.length ?? 0) - publishedCount

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Link to="/admin/test-banks" className="text-sm text-blue-600 hover:text-blue-800">
          Тест банктары
        </Link>
        <span className="text-gray-400">/</span>
        <h1 className="text-2xl font-bold text-gray-900">{bank.name}</h1>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-6">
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

      <div className="flex items-center justify-between mb-4">
        <div className="text-sm text-gray-500">
          {bank.quarter} тоқсан, {bank.academicYear} ж.
        </div>
        {selectedTests.length > 0 && (
          <Button onClick={() => setCopyTests(selectedTests)}>
            Басқа банкке көшіру ({selectedTests.length})
          </Button>
        )}
      </div>

      {tests && tests.length > 0 ? (
        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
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
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Мәртебе</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Әрекеттер</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {tests.map((test) => (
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
                  <td className="px-4 py-3 text-sm text-gray-900">{formatTestTitle(test)}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{test.subject}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{getCreatorName(test.createdBy)}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{test.questionCount}</td>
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
                      <button
                        onClick={() => void handlePublishToggle(test)}
                        disabled={submitting}
                        className="text-sm text-indigo-600 hover:text-indigo-800 disabled:opacity-40 cursor-pointer"
                      >
                        {test.published ? 'Алу' : 'Жариялау'}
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
          </table>
        </div>
      ) : (
        <p className="text-gray-500 text-center py-8">Бұл банкте тесттер әлі жоқ</p>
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
