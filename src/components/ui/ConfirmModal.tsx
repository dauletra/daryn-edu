import type { ReactNode } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'

interface ConfirmModalProps {
  isOpen: boolean
  title: string
  children: ReactNode
  confirmLabel: string
  /** danger — для действий, которые прячут или удаляют что-то у учеников. */
  variant?: 'primary' | 'danger'
  isLoading?: boolean
  onConfirm: () => void
  onClose: () => void
}

/** «Точно?» перед действием, которое меняет то, что видят ученики. */
export function ConfirmModal({ isOpen, title, children, confirmLabel, variant = 'danger', isLoading, onConfirm, onClose }: ConfirmModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Болдырмау</Button>
          <Button variant={variant} isLoading={isLoading} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      }
    >
      <div className="text-sm text-gray-600">{children}</div>
    </Modal>
  )
}
