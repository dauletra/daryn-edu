import { useState } from 'react'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getUsers, createModerator, toggleModeratorStatus } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Badge } from '@/components/ui/Badge'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { DataTable } from '@/components/ui/DataTable'
import { validateField, required, emailRule, minLength } from '@/utils/validation'

export function ModeratorsPage() {
  const { data: moderators, loading, refetch } = useFirestoreQuery(() => getUsers('moderator'))
  const { showSuccess, showError } = useToast()
  const [modalOpen, setModalOpen] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)

  const resetForm = () => {
    setName('')
    setEmail('')
    setPassword('')
    setErrors({})
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    const newErrors: Record<string, string> = {}
    const nameErr = validateField(name, [required])
    const emailErr = validateField(email, [required, emailRule])
    const passErr = validateField(password, [required, minLength(6)])
    if (nameErr) newErrors.name = nameErr
    if (emailErr) newErrors.email = emailErr
    if (passErr) newErrors.password = passErr
    setErrors(newErrors)
    if (Object.keys(newErrors).length > 0) return

    setSubmitting(true)
    try {
      await createModerator(name.trim(), email.trim(), password)
      showSuccess('Модератор жасалды')
      setModalOpen(false)
      resetForm()
      refetch()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Жасау қатесі'
      if (msg.includes('email-already-in-use')) {
        showError('Бұл email тіркелген')
      } else {
        showError(msg)
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleStatus = async (uid: string, currentDisabled: boolean) => {
    try {
      await toggleModeratorStatus(uid, !currentDisabled)
      showSuccess(!currentDisabled ? 'Модератор бұғатталды' : 'Модератор бұғаттан шығарылды')
      refetch()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    }
  }

  if (loading) return <LoadingSpinner />

  return (
    <div>
      <PageHeader title="Модераторлар" actions={<Button onClick={() => setModalOpen(true)}>Модератор қосу</Button>} />

      <DataTable
        rows={moderators ?? []}
        rowKey={(mod) => mod.uid}
        empty={<p className="text-gray-500">Модераторлар әлі жоқ</p>}
        columns={[
          { key: 'name', header: 'Аты-жөні', cell: (mod) => mod.name, primary: true, className: 'text-gray-900' },
          { key: 'email', header: 'Email', cell: (mod) => mod.email, className: 'text-gray-500 break-all' },
          {
            key: 'status',
            header: 'Мәртебе',
            cell: (mod) => (
              <Badge variant={mod.disabled ? 'danger' : 'success'}>
                {mod.disabled ? 'Бұғатталған' : 'Белсенді'}
              </Badge>
            ),
          },
        ]}
        actions={(mod) => [
          {
            label: mod.disabled ? 'Бұғаттан шығару' : 'Бұғаттау',
            variant: mod.disabled ? 'default' : 'danger',
            onClick: () => void handleToggleStatus(mod.uid, !!mod.disabled),
          },
        ]}
      />

      <Modal isOpen={modalOpen} onClose={() => { setModalOpen(false); resetForm() }} title="Жаңа модератор">
        <form onSubmit={handleCreate} className="flex flex-col gap-4">
          <Input label="Аты-жөні" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
          <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
          <Input label="Құпиясөз" type="password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="secondary" type="button" onClick={() => { setModalOpen(false); resetForm() }}>
              Болдырмау
            </Button>
            <Button type="submit" isLoading={submitting}>Жасау</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
