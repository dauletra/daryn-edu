import { useState } from 'react'
import { copyTestsFn } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { formatTestTitle } from '@/utils/testTitle'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import type { Test, TestBank } from '@/types'

interface CopyTestsModalProps {
  /** Tests to copy; the modal is open while the list is non-empty. */
  tests: Test[]
  banks: TestBank[]
  onClose: () => void
  onCopied: () => void
}

export function CopyTestsModal({ tests, banks, onClose, onCopied }: CopyTestsModalProps) {
  const { showSuccess, showError } = useToast()
  const [targetBankId, setTargetBankId] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // A test can't be copied into the bank it already belongs to
  const sourceBankIds = new Set(tests.map((t) => t.testBankId))
  const targetBanks = banks.filter((b) => !sourceBankIds.has(b.id))

  const handleClose = () => {
    if (submitting) return
    setTargetBankId('')
    onClose()
  }

  const handleCopy = async () => {
    if (!targetBankId) return
    setSubmitting(true)
    try {
      const res = await copyTestsFn(tests.map((t) => t.id), targetBankId)
      const parts = [`${res.copied} тест көшірілді`]
      if (res.renumbered > 0) parts.push(`${res.renumbered} тестке жаңа нұсқа нөмірі берілді`)
      if (res.failed.length > 0) {
        showError(`${parts.join(', ')}. ${res.failed.length} тестті көшіру мүмкін болмады`)
      } else {
        showSuccess(parts.join(', '))
      }
      setTargetBankId('')
      onCopied()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Көшіру қатесі')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal isOpen={tests.length > 0} onClose={handleClose} title="Тесттерді басқа банкке көшіру">
      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">Мақсатты банк</label>
        <select
          value={targetBankId}
          onChange={(e) => setTargetBankId(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        >
          <option value="">Банкті таңдаңыз</option>
          {targetBanks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.quarter} тоқсан, {b.academicYear} ж.)
            </option>
          ))}
        </select>
      </div>

      <div className="mb-4">
        <div className="text-sm font-medium text-gray-700 mb-1">Таңдалған тесттер ({tests.length})</div>
        <ul className="max-h-48 overflow-auto text-sm text-gray-600 border border-gray-200 rounded-lg divide-y divide-gray-100">
          {tests.map((t) => (
            <li key={t.id} className="px-3 py-1.5">{formatTestTitle(t)}</li>
          ))}
        </ul>
      </div>

      <p className="text-xs text-gray-500 mb-4">
        Көшірмелер сұрақтарымен бірге жоба ретінде жасалады, авторы сақталады.
        Банкте сол нұсқа бұрыннан болса, келесі бос нұсқа нөмірі беріледі.
      </p>

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={handleClose} disabled={submitting}>Болдырмау</Button>
        <Button isLoading={submitting} disabled={!targetBankId} onClick={() => void handleCopy()}>
          Көшіру
        </Button>
      </div>
    </Modal>
  )
}
