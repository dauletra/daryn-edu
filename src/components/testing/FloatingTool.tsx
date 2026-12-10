import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { IconButton } from '@/components/ui/IconButton'
import { CloseIcon } from '@/components/ui/icons'

interface FloatingToolProps {
  title: string
  /** Закрыт — окно остаётся смонтированным, но скрыто: состояние и позиция сохраняются. */
  open: boolean
  onClose: () => void
  /** Начальное место — сразу под шапкой теста (не закрывает таймер, кнопки шапки и «Алға»): справа или по центру. */
  align?: 'right' | 'center'
  /** Сдвиг вниз от шапки — чтобы несколько таблиц не открывались ровно друг на друге. */
  offsetY?: number
  width?: number
  /** data-tool: по нему инструмент понимает, что фокус внутри его окна. */
  toolId?: string
  children: ReactNode
}

/** Отступ от края экрана. */
const EDGE = 8
/** Запасной отступ сверху, если шапки теста нет. */
const TOP_OFFSET = 80
/** Шапка страницы теста (кнопки инструментов, таймер): окна по умолчанию открываются под ней. */
const TOOLS_HEADER_ATTR = 'data-tools-header' // атрибут шапки в TestTakingPage
/** Сколько окна должно остаться на экране слева при перетаскивании за край (кнопка «×» справа видна всегда). */
const MIN_VISIBLE = 160
/** Окна инструментов — между шапкой теста (z-20) и модалками/предупреждениями (z-50). */
const BASE_Z = 40

// --- Порядок окон: последнее, с которым работали, — сверху ---
let order: readonly string[] = []
const listeners = new Set<() => void>()
const setOrder = (next: readonly string[]) => {
  order = next
  listeners.forEach((l) => l())
}
const raise = (id: string) => {
  if (order[order.length - 1] !== id) setOrder([...order.filter((x) => x !== id), id])
}
const lower = (id: string) => {
  if (order.includes(id)) setOrder(order.filter((x) => x !== id))
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
const getOrder = () => order

/**
 * Окно инструмента (калькулятор, таблицы).
 * ≥ sm — плавающее окно, тащится мышью или пальцем (pointer events), поднимается наверх по касанию;
 * < sm — шторка снизу на всю ширину без перетаскивания.
 * Esc закрывает верхнее окно. Рендерится inline (не через портал), чтобы оставаться внутри fullscreen.
 */
export function FloatingTool({
  title,
  open,
  onClose,
  align = 'right',
  offsetY = 0,
  width = 300,
  toolId,
  children,
}: FloatingToolProps) {
  const id = useId()
  const isSheet = !useMediaQuery('(min-width: 640px)')
  const viewport = useViewportSize()
  const ref = useRef<HTMLDivElement>(null)
  // Широкие таблицы (до 760px) на планшете в портрете не должны вылезать за экран
  const effectiveWidth = Math.min(width, viewport.width - EDGE * 2)

  // Окно монтируется при первом открытии — сразу под шапкой теста
  const [pos, setPos] = useState(() => {
    const w = Math.min(width, viewport.width - EDGE * 2)
    const x = align === 'center' ? (viewport.width - w) / 2 + offsetY : viewport.width - w - 24
    return { x, y: viewport.top + offsetY }
  })

  const zOrder = useSyncExternalStore(subscribe, getOrder)
  const rank = zOrder.indexOf(id)
  const isTop = rank !== -1 && rank === zOrder.length - 1

  useEffect(() => {
    if (!open) return
    raise(id)
    // Фокус в окно: Esc и клавиатура калькулятора работают сразу, скринридер объявляет окно
    ref.current?.focus({ preventScroll: true })
    return () => lower(id)
  }, [open, id])

  useEffect(() => {
    if (!open || !isTop) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, isTop, onClose])

  // Позиция всегда в пределах экрана — и при перетаскивании, и после поворота планшета:
  // справа окно не уходит за край (там «×»), слева может уйти, оставив MIN_VISIBLE px;
  // сверху — не выше шапки теста (таймер и кнопки инструментов всегда видны).
  const clamp = (p: { x: number; y: number }) => ({
    x: Math.min(Math.max(p.x, -(effectiveWidth - MIN_VISIBLE)), viewport.width - effectiveWidth - EDGE),
    y: Math.min(Math.max(p.y, viewport.top), viewport.height - 48),
  })

  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; offsetX: number; offsetY: number } | null>(null)

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isSheet || (e.target as HTMLElement).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const { x, y } = clamp(pos)
    dragRef.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, offsetX: x, offsetY: y }
    e.preventDefault()
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    setPos(clamp({ x: drag.offsetX + e.clientX - drag.startX, y: drag.offsetY + e.clientY - drag.startY }))
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null
  }

  const onWindowPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    raise(id)
    // Клик по пустому месту окна держит фокус внутри (для клавиатуры калькулятора)
    if (!e.currentTarget.contains(document.activeElement)) e.currentTarget.focus({ preventScroll: true })
  }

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

  const common = {
    ref,
    role: 'dialog',
    'aria-label': title,
    'data-tool': toolId,
    tabIndex: -1,
    hidden: !open,
    onPointerDown: onWindowPointerDown,
  } as const
  const zIndex = BASE_Z + Math.max(rank, 0)

  if (isSheet) {
    return (
      <div
        {...common}
        className="fixed inset-x-0 bottom-0 flex max-h-[75dvh] flex-col bg-white rounded-t-2xl shadow-sheet border-t border-gray-200 select-none outline-none"
        style={{ zIndex }}
      >
        {header}
        <div className="min-h-0 overflow-auto overscroll-contain p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    )
  }

  const { x, y } = clamp(pos)
  return (
    <div
      {...common}
      className="fixed flex flex-col bg-white rounded-xl shadow-2xl border border-gray-200 select-none outline-none"
      style={{ left: x, top: y, width: effectiveWidth, maxHeight: `calc(100dvh - ${y + EDGE}px)`, zIndex }}
    >
      {header}
      <div className="min-h-0 overflow-auto overscroll-contain p-3">{children}</div>
    </div>
  )
}

/** Размер экрана и верхняя граница для окон — низ шапки теста (её высота зависит от баннера fullscreen и ширины). */
function useViewportSize() {
  const [size, setSize] = useState(measureViewport)
  useEffect(() => {
    let frame = 0
    // Через кадр: после поворота/fullscreen шапка успевает перестроиться
    const onResize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setSize(measureViewport()))
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      cancelAnimationFrame(frame)
    }
  }, [])
  return size
}

function measureViewport() {
  const header = document.querySelector(`[${TOOLS_HEADER_ATTR}]`)
  const top = header ? Math.max(EDGE, Math.round(header.getBoundingClientRect().bottom) + EDGE) : TOP_OFFSET
  return { width: window.innerWidth, height: window.innerHeight, top }
}
