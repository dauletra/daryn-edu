import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getBankTestCounts, createTestBank, updateTestBank, deleteTestBank } from '@/services/db'
import { useBank } from '@/context/BankContext'
import { useToast } from '@/context/ToastContext'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Badge } from '@/components/ui/Badge'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { ActionMenu } from '@/components/ui/ActionMenu'
import { isBankOpen } from '@/utils/testTitle'
import { getCurrentAcademicYear } from '@/utils/academicYear'
import type { TestBank } from '@/types'

const QUARTERS = [1, 2, 3, 4] as const
// Учебный год, а не календарный: банк 3–4 тоқсана, созданный в январе, относится к году, начавшемуся в сентябре
const CURRENT_YEAR = getCurrentAcademicYear()
const YEAR_OPTIONS = Array.from({ length: 8 }, (_, i) => CURRENT_YEAR - 2 + i)

export function TestBanksPage() {
  // Shared with the bank picker in the header, so changes show up there immediately
  const { banks, loading: loadingBanks, refetchBanks } = useBank()
  // Только числа по банкам (агрегатные запросы), а не все тесты всех лет
  const bankIdsKey = banks.map((b) => b.id).join(',')
  const { data: testCounts, loading: loadingTests } = useFirestoreQuery(
    () => getBankTestCounts(bankIdsKey ? bankIdsKey.split(',') : []),
    [bankIdsKey]
  )
  const { showSuccess, showError } = useToast()

  const [showCreate, setShowCreate] = useState(false)
  const [editingBank, setEditingBank] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [quarter, setQuarter] = useState<1 | 2 | 3 | 4>(1)
  const [academicYear, setAcademicYear] = useState(String(CURRENT_YEAR))
  // New banks start closed so moderators don't drift into a bank prepared in advance
  const [openForModerators, setOpenForModerators] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)

  const getTestsCountForBank = (bankId: string) => testCounts?.get(bankId)?.total ?? 0
  const getPublishedCountForBank = (bankId: string) => testCounts?.get(bankId)?.published ?? 0

  const resetForm = () => {
    setName('')
    setQuarter(1)
    setAcademicYear(String(CURRENT_YEAR))
    setOpenForModerators(false)
  }

  const handleToggleLock = async (bank: TestBank) => {
    setTogglingId(bank.id)
    try {
      const locked = isBankOpen(bank)
      await updateTestBank(bank.id, { locked })
      showSuccess(locked ? 'Банк модераторлар үшін жабылды' : 'Банк модераторлар үшін ашылды')
      await refetchBanks()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    } finally {
      setTogglingId(null)
    }
  }

  const openEdit = (bankId: string) => {
    const bank = banks?.find((b) => b.id === bankId)
    if (!bank) return
    setName(bank.name)
    setQuarter(bank.quarter)
    setAcademicYear(String(bank.academicYear))
    setEditingBank(bankId)
  }

  const handleCreate = async () => {
    if (!name.trim()) {
      showError('Атауын көрсетіңіз')
      return
    }
    setSubmitting(true)
    try {
      await createTestBank({
        name: name.trim(),
        quarter,
        academicYear: Number(academicYear),
        locked: !openForModerators,
      })
      showSuccess('Тест банкі жасалды')
      setShowCreate(false)
      resetForm()
      void refetchBanks()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Жасау қатесі')
    } finally {
      setSubmitting(false)
    }
  }

  const handleUpdate = async () => {
    if (!editingBank || !name.trim()) return
    setSubmitting(true)
    try {
      await updateTestBank(editingBank, { name: name.trim(), quarter, academicYear: Number(academicYear) })
      showSuccess('Банк жаңартылды')
      setEditingBank(null)
      resetForm()
      void refetchBanks()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Жаңарту қатесі')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      await deleteTestBank(confirmDelete)
      showSuccess('Банк жойылды')
      setConfirmDelete(null)
      void refetchBanks()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Жою қатесі')
    }
  }

  if (loadingBanks || (loadingTests && !testCounts)) return <LoadingSpinner />

  return (
    <div>
      <PageHeader
        title="Тест банктары"
        actions={<Button onClick={() => { resetForm(); setShowCreate(true) }}>Банк жасау</Button>}
      />

      {banks && banks.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
          {banks.map((bank) => {
            const testsCount = getTestsCountForBank(bank.id)
            const publishedCount = getPublishedCountForBank(bank.id)
            return (
              <div key={bank.id} className="bg-white rounded-xl shadow-sm p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      to={`/admin/test-banks/${bank.id}`}
                      className="font-medium text-gray-900 hover:text-blue-600 break-words"
                    >
                      {bank.name}
                    </Link>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-sm text-gray-500">
                      <span>{bank.quarter} тоқсан</span>
                      <span>{bank.academicYear}–{bank.academicYear + 1} оқу жылы</span>
                    </div>
                  </div>
                  {/* Телефон: редкие действия в меню «⋯» */}
                  <div className="sm:hidden -mr-2 -mt-2">
                    <ActionMenu
                      title={bank.name}
                      items={[
                        { label: 'Өңдеу', onClick: () => openEdit(bank.id) },
                        { label: 'Жою', variant: 'danger', onClick: () => setConfirmDelete(bank.id) },
                      ]}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={isBankOpen(bank) ? 'success' : 'danger'}>
                    {isBankOpen(bank) ? 'Модераторларға ашық' : '🔒 Жабық'}
                  </Badge>
                  <Badge variant="info">Тесттер: {testsCount}</Badge>
                  {testsCount > 0 && (
                    <Badge variant="success">Жарияланған: {publishedCount}</Badge>
                  )}
                </div>
                <div className="mt-auto flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    className="text-xs"
                    isLoading={togglingId === bank.id}
                    onClick={() => void handleToggleLock(bank)}
                  >
                    {isBankOpen(bank) ? 'Жабу' : 'Ашу'}
                  </Button>
                  <Link to={`/admin/test-banks/${bank.id}`}>
                    <Button variant="secondary" className="text-xs">Толығырақ</Button>
                  </Link>
                  <div className="hidden sm:flex items-center gap-2 ml-auto">
                    <Button variant="secondary" className="text-xs" onClick={() => openEdit(bank.id)}>
                      Өңдеу
                    </Button>
                    <Button variant="danger" className="text-xs" onClick={() => setConfirmDelete(bank.id)}>
                      Жою
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="text-center py-12">
          <p className="text-gray-500 mb-4">Тест банктары әлі жоқ</p>
          <Button onClick={() => { resetForm(); setShowCreate(true) }}>Алғашқы банкті жасау</Button>
        </div>
      )}

      {/* Create Modal */}
      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Тест банкін жасау">
        <div className="flex flex-col gap-4">
          <Input
            label="Атауы"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="3 тоқсан 2025"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-gray-700">Тоқсан</label>
              <select
                value={quarter}
                onChange={(e) => setQuarter(Number(e.target.value) as 1 | 2 | 3 | 4)}
                className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {QUARTERS.map((q) => (
                  <option key={q} value={q}>{q} тоқсан</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-gray-700">Оқу жылы</label>
              <select
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {YEAR_OPTIONS.map((y) => (
                  <option key={y} value={y}>{y}–{y + 1}</option>
                ))}
              </select>
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={openForModerators}
              onChange={(e) => setOpenForModerators(e.target.checked)}
              className="w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5 mt-0.5 shrink-0 cursor-pointer"
            />
            <span>
              Модераторларға бірден ашу
              <span className="block text-xs text-gray-500">
                Жабық банкте модераторлар тест жасай алмайды. Тесттерді толтыру уақыты келгенде ашыңыз.
              </span>
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowCreate(false)}>Болдырмау</Button>
            <Button onClick={handleCreate} isLoading={submitting}>Жасау</Button>
          </div>
        </div>
      </Modal>

      {/* Edit Modal */}
      <Modal isOpen={!!editingBank} onClose={() => { setEditingBank(null); resetForm() }} title="Банкті өңдеу">
        <div className="flex flex-col gap-4">
          <Input
            label="Атауы"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-gray-700">Тоқсан</label>
              <select
                value={quarter}
                onChange={(e) => setQuarter(Number(e.target.value) as 1 | 2 | 3 | 4)}
                className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {QUARTERS.map((q) => (
                  <option key={q} value={q}>{q} тоқсан</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-gray-700">Оқу жылы</label>
              <select
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {YEAR_OPTIONS.map((y) => (
                  <option key={y} value={y}>{y}–{y + 1}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setEditingBank(null); resetForm() }}>Болдырмау</Button>
            <Button onClick={handleUpdate} isLoading={submitting}>Сақтау</Button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation */}
      <Modal isOpen={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="Банкті жою керек пе?">
        <p className="text-sm text-gray-600 mb-4">Жою тек банкте тесттер болмаған жағдайда мүмкін.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(null)}>Болдырмау</Button>
          <Button variant="danger" onClick={handleDelete}>Жою</Button>
        </div>
      </Modal>
    </div>
  )
}
