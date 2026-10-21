import { useState, type ReactNode } from 'react'
import { FilterIcon, ChevronDownIcon } from '@/components/ui/icons'

interface FilterBarProps {
  children: ReactNode
  /** Сколько фильтров выбрано — показывается на кнопке у телефона. */
  activeCount?: number
  onReset?: () => void
  className?: string
}

/**
 * ≥ sm — фильтры в строку с переносом.
 * < sm — свёрнуты под кнопкой «Сүзгілер», раскрываются на всю ширину.
 */
export function FilterBar({ children, activeCount = 0, onReset, className = 'mb-4' }: FilterBarProps) {
  const [open, setOpen] = useState(false)

  return (
    <div className={className}>
      <div className="flex items-center gap-2 sm:hidden">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex flex-1 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm font-medium text-gray-700 cursor-pointer"
        >
          <FilterIcon className="size-4" />
          Сүзгілер
          {activeCount > 0 && (
            <span className="rounded-full bg-blue-600 px-1.5 text-xs font-semibold leading-5 text-white">
              {activeCount}
            </span>
          )}
          <ChevronDownIcon className={`ml-auto size-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {onReset && activeCount > 0 && (
          <button
            type="button"
            onClick={onReset}
            className="px-3 py-2.5 text-sm text-gray-500 hover:text-gray-800 cursor-pointer"
          >
            Тазалау
          </button>
        )}
      </div>

      <div
        className={`${open ? 'flex' : 'hidden'} mt-2 flex-col gap-3 rounded-xl bg-white p-3 shadow-sm sm:mt-0 sm:flex sm:flex-row sm:flex-wrap sm:items-end sm:bg-transparent sm:p-0 sm:shadow-none [&>*]:w-full sm:[&>*]:w-auto`}
      >
        {children}
      </div>
    </div>
  )
}
