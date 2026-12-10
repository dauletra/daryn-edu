import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { CloseIcon } from '@/components/ui/icons'
import {
  TOOLS,
  clampDockHeight,
  clampDockWidth,
  defaultDockWidth,
  type ToolKey,
} from './toolsConfig'

interface ToolDockProps {
  /** Инструменты, разрешённые в тесте (порядок вкладок). */
  tools: readonly ToolKey[]
  /** Открытая вкладка; null — панель закрыта (но смонтирована: состояние инструментов сохраняется). */
  active: ToolKey | null
  /** true — панель справа от вопроса, false — снизу. */
  side: boolean
  onSelect: (key: ToolKey) => void
  onClose: () => void
  renderTool: (key: ToolKey, visible: boolean) => ReactNode
}

const RESIZE_STEP = 32

/**
 * Панель инструментов с вкладками. Вопрос остаётся виден рядом (справа — на широком экране,
 * снизу — на планшете в портрете). Ширину/высоту можно тянуть за край.
 * Инструмент монтируется при первом открытии и дальше только скрывается.
 */
export function ToolDock({ tools, active, side, onSelect, onClose, renderTool }: ToolDockProps) {
  const viewport = useViewportSize()
  const [width, setWidth] = useState(() =>
    defaultDockWidth(window.innerWidth, tools.length === 1 && tools[0] === 'calc'),
  )
  const [height, setHeight] = useState(() => Math.round(window.innerHeight * 0.5))

  // Монтируем инструмент при первом открытии (корректировка состояния по пропсам во время рендера)
  const [mounted, setMounted] = useState<readonly ToolKey[]>([])
  if (active && !mounted.includes(active)) setMounted([...mounted, active])

  const panelRefs = useRef<Partial<Record<ToolKey, HTMLDivElement | null>>>({})
  // Фокус в открытую вкладку: клавиатура калькулятора и Esc работают сразу
  useEffect(() => {
    if (active) panelRefs.current[active]?.focus({ preventScroll: true })
  }, [active])

  const size = side ? clampDockWidth(width, viewport.width) : clampDockHeight(height, viewport.height)
  const setSize = (next: number) =>
    side ? setWidth(clampDockWidth(next, viewport.width)) : setHeight(clampDockHeight(next, viewport.height))

  // --- Изменение размера за край панели ---
  const dragRef = useRef<{ pointerId: number; start: number; startSize: number } | null>(null)
  const onHandleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { pointerId: e.pointerId, start: side ? e.clientX : e.clientY, startSize: size }
    e.preventDefault()
  }
  const onHandleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    // Край панели — слева (side) или сверху: тянем от вопроса — панель шире
    setSize(drag.startSize - ((side ? e.clientX : e.clientY) - drag.start))
  }
  const onHandleUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null
  }
  const onHandleKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const grow = side ? 'ArrowLeft' : 'ArrowUp'
    const shrink = side ? 'ArrowRight' : 'ArrowDown'
    if (e.key === grow) setSize(size + RESIZE_STEP)
    else if (e.key === shrink) setSize(size - RESIZE_STEP)
    else return
    e.preventDefault()
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault()
      onClose()
    }
  }

  return (
    <aside
      aria-label="Құралдар"
      hidden={!active}
      onKeyDown={onKeyDown}
      className={`@container/dock relative shrink-0 flex flex-col bg-white select-none ${
        side ? 'h-full border-l border-gray-200' : 'w-full border-t border-gray-200 shadow-sheet'
      }`}
      style={side ? { width: size } : { height: size }}
    >
      {/* Край для изменения размера */}
      <div
        role="separator"
        aria-orientation={side ? 'vertical' : 'horizontal'}
        aria-label="Панель өлшемін өзгерту"
        aria-valuenow={Math.round(size)}
        tabIndex={0}
        onPointerDown={onHandleDown}
        onPointerMove={onHandleMove}
        onPointerUp={onHandleUp}
        onPointerCancel={onHandleUp}
        onKeyDown={onHandleKey}
        className={`group absolute z-10 touch-none flex items-center justify-center outline-none ${
          side ? '-left-2 inset-y-0 w-4 cursor-col-resize' : '-top-2 inset-x-0 h-4 cursor-row-resize'
        }`}
      >
        <span
          className={`rounded-full bg-gray-300 group-hover:bg-blue-400 group-focus-visible:bg-blue-500 ${
            side ? 'h-12 w-1' : 'h-1 w-12'
          }`}
        />
      </div>

      <div className="flex items-center gap-1 border-b border-gray-200 bg-gray-50 pl-2 pr-1 py-1">
        <div role="tablist" aria-label="Құралдар" className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {tools.map((key) => {
            const { label, title, Icon } = TOOLS[key]
            const selected = key === active
            return (
              <button
                key={key}
                type="button"
                role="tab"
                id={`tool-tab-${key}`}
                aria-selected={selected}
                aria-controls={`tool-panel-${key}`}
                title={title}
                onClick={() => onSelect(key)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 h-9 text-sm font-medium cursor-pointer transition-colors ${
                  selected ? 'bg-white text-blue-700 shadow-sm ring-1 ring-gray-200' : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <Icon className="size-4 shrink-0" />
                <span className={tools.length > 2 ? 'hidden @min-[440px]/dock:inline' : ''}>{label}</span>
              </button>
            )
          })}
        </div>
        <IconButton label="Құралдарды жабу" size="sm" onClick={onClose}>
          <CloseIcon className="size-4" />
        </IconButton>
      </div>

      {tools.filter((key) => mounted.includes(key)).map((key) => (
        <div
          key={key}
          ref={(el) => { panelRefs.current[key] = el }}
          role="tabpanel"
          id={`tool-panel-${key}`}
          aria-labelledby={`tool-tab-${key}`}
          data-tool-panel={key}
          tabIndex={-1}
          hidden={key !== active}
          className="@container min-h-0 flex-1 overflow-auto overscroll-contain p-3 outline-none"
        >
          {renderTool(key, key === active)}
        </div>
      ))}
    </aside>
  )
}

function useViewportSize() {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}
