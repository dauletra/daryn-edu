import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getClasses, createClass, getTestBanks } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Badge } from '@/components/ui/Badge'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { ChevronRightIcon } from '@/components/ui/icons'
import { validateField, required } from '@/utils/validation'
import { formatAcademicYear, isActiveClass } from '@/utils/academicYear'
import type { Class } from '@/types'

const byLevelAndName = (a: Class, b: Class) =>
  (a.classLevel ?? 99) - (b.classLevel ?? 99) || a.name.localeCompare(b.name)

export function ClassesListPage({ basePath }: { basePath: string }) {
  const { user } = useAuth()
  const { data: allClasses, loading, refetch } = useFirestoreQuery(() => getClasses())
  const { data: testBanks } = useFirestoreQuery(() => getTestBanks())
  const { showSuccess, showError } = useToast()
  const [showArchive, setShowArchive] = useState(false)

  const classes = (allClasses ?? []).filter(isActiveClass).sort(byLevelAndName)
  // Archived classes grouped by academic year, newest year first
  const archiveByYear = Object.entries(
    (allClasses ?? [])
      .filter((c) => c.archived)
      .reduce<Record<string, Class[]>>((acc, c) => {
        const key = String(c.academicYear ?? 0)
        ;(acc[key] ??= []).push(c)
        return acc
      }, {})
  ).sort(([a], [b]) => Number(b) - Number(a))

  const getBankLabel = (bankId?: string) => {
    if (!bankId) return null
    const bank = testBanks?.find((b) => b.id === bankId)
    if (!bank) return null
    return `${bank.name} · ${bank.quarter} тоқс. ${bank.academicYear}–${bank.academicYear + 1}`
  }

  const [modalOpen, setModalOpen] = useState(false)
  const [className, setClassName] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)

  const resetForm = () => {
    setClassName('')
    setErrors({})
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    const nameErr = validateField(className, [required])
    if (nameErr) {
      setErrors({ name: nameErr })
      return
    }
    setSubmitting(true)
    try {
      await createClass(className.trim(), user!.uid)
      showSuccess('Сынып жасалды')
      setModalOpen(false)
      resetForm()
      refetch()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Жасау қатесі')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <LoadingSpinner />

  return (
    <div>
      <PageHeader
        title="Сыныптар"
        menuItems={[
          archiveByYear.length > 0 && {
            label: showArchive ? 'Ағымдағы сыныптар' : 'Мұрағат',
            onClick: () => setShowArchive((v) => !v),
          },
        ]}
        actions={!showArchive && <Button onClick={() => setModalOpen(true)}>Сынып жасау</Button>}
      />

      {showArchive ? (
        <div className="flex flex-col gap-6">
          {archiveByYear.map(([year, yearClasses]) => (
            <section key={year}>
              <h2 className="text-sm font-semibold text-gray-500 mb-2">
                {Number(year) ? `${formatAcademicYear(Number(year))} оқу жылы` : 'Оқу жылы көрсетілмеген'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                {[...yearClasses].sort(byLevelAndName).map((cls) => (
                  <Link
                    key={cls.id}
                    to={`${basePath}/${cls.id}`}
                    className="bg-white rounded-xl shadow-sm p-4 hover:bg-gray-50 active:bg-gray-50 transition-colors flex items-center gap-3"
                  >
                    <span className="min-w-0 flex-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-medium text-gray-700">{cls.name}</span>
                      <Badge variant="info">{cls.studentIds?.length ?? 0} оқушы</Badge>
                    </span>
                    <ChevronRightIcon className="size-5 shrink-0 text-gray-400" />
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : classes.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
          {classes.map((cls) => (
            <Link
              key={cls.id}
              to={`${basePath}/${cls.id}`}
              className="bg-white rounded-xl shadow-sm p-4 hover:bg-gray-50 active:bg-gray-50 transition-colors flex items-center gap-3"
            >
              <div className="min-w-0 flex-1">
                <span className="block text-lg font-semibold text-gray-900">{cls.name}</span>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge variant="info">{cls.studentIds?.length ?? 0} оқушы</Badge>
                  {getBankLabel(cls.activeBankId) && (
                    <Badge variant="warning">{getBankLabel(cls.activeBankId)}</Badge>
                  )}
                </div>
              </div>
              <ChevronRightIcon className="size-5 shrink-0 text-gray-400" />
            </Link>
          ))}
        </div>
      ) : (
        <div className="text-center py-12">
          <p className="text-gray-500 mb-4">Сыныптар әлі жоқ</p>
          <Button onClick={() => setModalOpen(true)}>Бірінші сыныпты жасау</Button>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => { setModalOpen(false); resetForm() }} title="Жаңа сынып">
        <form onSubmit={handleCreate} className="flex flex-col gap-4">
          <Input
            label="Сынып атауы"
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            error={errors.name}
            placeholder="11А"
          />
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="secondary" type="button" onClick={() => { setModalOpen(false); resetForm() }}>Болдырмау</Button>
            <Button type="submit" isLoading={submitting}>Жасау</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
