import { useState } from 'react'
import { resetStudentPassword } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { printCredentials } from '@/pages/shared/printCredentials'

interface Props {
  student: { uid: string; name: string; email: string } | null
  className?: string
  onClose: () => void
  /** After a successful reset (admins refresh the stored passwords). */
  onReset?: () => void
}

/**
 * Confirm → new password from the server → shown once (moderators can't see
 * stored passwords, so this is their only way to give a student access again).
 */
export function ResetPasswordModal({ student, className, onClose, onReset }: Props) {
  const { showError } = useToast()
  const [busy, setBusy] = useState(false)
  const [password, setPassword] = useState<string | null>(null)

  const close = () => {
    if (busy) return
    setPassword(null)
    onClose()
  }

  const handleReset = async () => {
    if (!student) return
    setBusy(true)
    try {
      setPassword(await resetStudentPassword(student.uid))
      onReset?.()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Қате')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal isOpen={!!student} onClose={close} title="Құпиясөзді жаңарту">
      {student && !password && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-600">
            <strong>{student.name}</strong> үшін жаңа құпиясөз жасалады. Ескі құпиясөз жұмыс істемей қалады.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close} disabled={busy}>Болдырмау</Button>
            <Button isLoading={busy} onClick={() => void handleReset()}>Жаңарту</Button>
          </div>
        </div>
      )}
      {student && password && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-600">Жаңа кіру деректері. Оқушыға беріңіз:</p>
          <div className="rounded-lg bg-gray-50 p-3 text-sm">
            <p className="font-medium text-gray-900">{student.name}</p>
            <p className="font-mono text-xs text-gray-600 select-all break-all">{student.email}</p>
            <p className="font-mono text-lg text-gray-900 select-all mt-1">{password}</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => printCredentials(className ?? '', [{ name: student.name, email: student.email, password }])}
            >
              Басып шығару
            </Button>
            <Button onClick={close}>Жабу</Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
