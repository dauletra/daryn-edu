import { useCallback, useEffect, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useEscapeKey, useScrollLock } from '@/hooks/useOverlay'
import { IconButton } from '@/components/ui/IconButton'
import { MoreIcon } from '@/components/ui/icons'

export interface ActionMenuItem {
  label: string
  onClick?: () => void
  /** Переход по маршруту вместо onClick. */
  to?: string
  variant?: 'default' | 'danger'
  disabled?: boolean
}

interface ActionMenuProps {
  items: (ActionMenuItem | false | null | undefined)[]
  /** Подпись кнопки-триггера (aria-label). */
  label?: string
  /** Заголовок шторки на телефоне (например, имя строки). */
  title?: string
  size?: 'sm' | 'md'
}

const MENU_WIDTH = 224
const ITEM_HEIGHT = 40

interface Position {
  top: number
  left: number
}

/**
 * Меню «⋯». ≥ sm — выпадающий список у кнопки (через портал, чтобы не обрезался
 * таблицей с overflow), < sm — шторка снизу с крупными пунктами.
 */
export function ActionMenu({ items, label = 'Әрекеттер', title, size = 'sm' }: ActionMenuProps) {
  const navigate = useNavigate()
  const isSheet = !useMediaQuery('(min-width: 640px)')
  const [position, setPosition] = useState<Position | null>(null)
  const open = position !== null
  const close = useCallback(() => setPosition(null), [])
  const visible = items.filter(Boolean) as ActionMenuItem[]

  useEscapeKey(open, close)
  useScrollLock(open && isSheet)

  // Выпадающий список привязан к координатам кнопки — при прокрутке закрываем
  useEffect(() => {
    if (!open || isSheet) return
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open, isSheet, close])

  if (visible.length === 0) return null

  const handleOpen = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    const height = visible.length * ITEM_HEIGHT + 8
    const fitsBelow = rect.bottom + 4 + height < window.innerHeight
    setPosition({
      top: fitsBelow ? rect.bottom + 4 : Math.max(8, rect.top - 4 - height),
      left: Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8)),
    })
  }

  const run = (item: ActionMenuItem) => {
    close()
    if (item.to) navigate(item.to)
    else item.onClick?.()
  }

  const itemClass = (item: ActionMenuItem) =>
    `w-full text-left px-4 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
      item.variant === 'danger' ? 'text-red-600 hover:bg-red-50' : 'text-gray-800 hover:bg-gray-100'
    }`

  return (
    <>
      <IconButton label={label} size={size} onClick={handleOpen} aria-haspopup="menu" aria-expanded={open}>
        <MoreIcon />
      </IconButton>

      {open &&
        createPortal(
          isSheet ? (
            <div className="fixed inset-0 z-50 flex items-end" onClick={(e) => e.stopPropagation()}>
              <div className="fixed inset-0 bg-black/40" onClick={close} />
              <div
                role="menu"
                className="relative w-full rounded-t-2xl bg-white pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-sheet"
              >
                <div className="mx-auto mt-2 mb-1 h-1 w-10 rounded-full bg-gray-300" aria-hidden="true" />
                {title && (
                  <p className="truncate border-b border-gray-100 px-4 pb-2 text-sm font-medium text-gray-500">{title}</p>
                )}
                {visible.map((item) => (
                  <button
                    key={item.label}
                    role="menuitem"
                    disabled={item.disabled}
                    onClick={() => run(item)}
                    className={`${itemClass(item)} py-3.5 text-base`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="fixed inset-0 z-50" onClick={(e) => { e.stopPropagation(); close() }}>
              <div
                role="menu"
                style={{ top: position.top, left: position.left, width: MENU_WIDTH }}
                className="fixed rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
                onClick={(e) => e.stopPropagation()}
              >
                {visible.map((item) => (
                  <button
                    key={item.label}
                    role="menuitem"
                    disabled={item.disabled}
                    onClick={() => run(item)}
                    className={`${itemClass(item)} py-2 text-sm`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ),
          document.body
        )}
    </>
  )
}
