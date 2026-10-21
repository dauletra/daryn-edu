import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { IconButton } from '@/components/ui/IconButton'
import { CloseIcon } from '@/components/ui/icons'

interface FloatingToolProps {
  title: string
  onClose: () => void
  defaultPosition?: { x: number; y: number }
  width?: number
  children: ReactNode
}

/** Отступ от края окна, ниже которого окно не сжимается и не утаскивается. */
const EDGE = 8

/**
 * Перетаскиваемое окно инструмента (калькулятор, таблицы).
 * ≥ sm — плавающее окно, тащится мышью или пальцем (pointer events);
 * < sm — шторка снизу на всю ширину без перетаскивания.
 * Рендерится inline (не через портал), чтобы оставаться внутри fullscreen.
 */
export function FloatingTool({
  title,
  onClose,
  defaultPosition,
  width = 300,
  children,
}: FloatingToolProps) {
  const isSheet = !useMediaQuery('(min-width: 640px)')
  const viewportWidth = useViewportWidth()
  // Широкие таблицы (до 760px) на планшете в портрете не должны вылезать за экран
  const effectiveWidth = Math.min(width, viewportWidth - EDGE * 2)

  const [pos, setPos] = useState(() => {
    const initialWidth = Math.min(width, window.innerWidth - EDGE * 2)
    // Окно должно целиком помещаться при открытии (defaultPosition задан для десктопа)
    const maxX = Math.max(EDGE, window.innerWidth - initialWidth - EDGE)
    if (defaultPosition) return { x: Math.min(defaultPosition.x, maxX), y: defaultPosition.y }
    // Default: top-right corner with padding
    return { x: Math.min(Math.max(EDGE, window.innerWidth - initialWidth - 24), maxX), y: 80 }
  })

  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; offsetX: number; offsetY: number } | null>(null)

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isSheet || (e.target as HTMLElement).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: pos.x,
      offsetY: pos.y,
    }
    e.preventDefault()
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    setPos({
      x: Math.max(0, Math.min(window.innerWidth - 100, drag.offsetX + dx)),
      y: Math.max(0, Math.min(window.innerHeight - 60, drag.offsetY + dy)),
    })
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null
  }

  // После поворота планшета окно не должно остаться за краем экрана
  const x = Math.max(0, Math.min(pos.x, viewportWidth - 100))

  const header = (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`flex items-center justify-between gap-2 pl-4 pr-1 py-1 bg-gray-100 border-b border-gray-200 ${
        isSheet ? 'rounded-t-2xl' : 'rounded-t-xl cursor-move touch-none'
      }`}
    >
      <span className="min-w-0 truncate text-sm font-semibold text-gray-700">{title}</span>
      <IconButton label="Жабу" size="sm" onClick={onClose}>
        <CloseIcon className="size-4" />
      </IconButton>
    </div>
  )

  if (isSheet) {
    return (
      <div className="fixed inset-x-0 bottom-0 z-40 flex max-h-[75dvh] flex-col bg-white rounded-t-2xl shadow-sheet border-t border-gray-200 select-none">
        {header}
        <div className="min-h-0 overflow-auto overscroll-contain p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    )
  }

  return (
    <div
      className="fixed flex flex-col bg-white rounded-xl shadow-2xl border border-gray-200 select-none"
      style={{ left: x, top: pos.y, width: effectiveWidth, maxHeight: `calc(100dvh - ${pos.y + EDGE}px)`, zIndex: 40 }}
    >
      {header}
      <div className="min-h-0 overflow-auto overscroll-contain p-3">{children}</div>
    </div>
  )
}

function useViewportWidth() {
  const [w, setW] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = () => setW(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return w
}
