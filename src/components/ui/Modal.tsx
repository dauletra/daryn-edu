import { useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useEscapeKey, useScrollLock } from '@/hooks/useOverlay'
import { IconButton } from '@/components/ui/IconButton'
import { CloseIcon } from '@/components/ui/icons'

type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** Ширина на ≥ sm. По умолчанию md (как раньше — max-w-lg). */
  size?: ModalSize
  /** Закреплённый низ (кнопки действий) — не прокручивается вместе с телом. */
  footer?: ReactNode
}

const SIZES: Record<ModalSize, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
  full: 'sm:max-w-[min(72rem,calc(100vw-3rem))]',
}

/**
 * < sm — шторка снизу на всю ширину (удобно большим пальцем),
 * ≥ sm — диалог по центру. Шапка и footer закреплены, прокручивается только тело.
 */
export function Modal({ isOpen, onClose, title, children, size = 'md', footer }: ModalProps) {
  const titleId = useId()
  useEscapeKey(isOpen, onClose)
  useScrollLock(isOpen)

  if (!isOpen) return null

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative flex w-full flex-col bg-white shadow-xl max-h-[92dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-xl ${SIZES[size]}`}
      >
        {/* Ручка шторки — визуальная подсказка на телефоне */}
        <div className="sm:hidden mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-gray-300" aria-hidden="true" />
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-200 py-2 pl-4 pr-2">
          <h2 id={titleId} className="min-w-0 text-lg font-semibold text-gray-900">
            {title}
          </h2>
          <IconButton label="Жабу" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 ${footer ? '' : 'pb-[max(1rem,env(safe-area-inset-bottom))]'}`}>
          {children}
        </div>
        {footer && (
          <div className="shrink-0 flex flex-wrap justify-end gap-2 border-t border-gray-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
