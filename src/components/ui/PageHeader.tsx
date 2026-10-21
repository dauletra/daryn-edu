import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu'
import { ChevronLeftIcon } from '@/components/ui/icons'

interface PageHeaderProps {
  title: ReactNode
  subtitle?: ReactNode
  back?: { to: string; label: string }
  /** Главные действия — видны всегда (обычно одна кнопка). */
  actions?: ReactNode
  /** Второстепенные действия: ≥ sm — кнопки, < sm — меню «⋯». */
  menuItems?: (ActionMenuItem | false | null | undefined)[]
  className?: string
}

export function PageHeader({ title, subtitle, back, actions, menuItems, className = 'mb-6' }: PageHeaderProps) {
  const secondary = (menuItems ?? []).filter(Boolean) as ActionMenuItem[]

  return (
    <div className={className}>
      {back && (
        <Link
          to={back.to}
          className="-ml-1 mb-2 inline-flex items-center gap-0.5 py-1 text-sm text-gray-500 hover:text-gray-800"
        >
          <ChevronLeftIcon className="size-4" />
          {back.label}
        </Link>
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 break-words">{title}</h1>
          {subtitle && <div className="mt-1 text-sm text-gray-500">{subtitle}</div>}
        </div>

        {(actions || secondary.length > 0) && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {secondary.map((item) =>
              item.to ? (
                <Link
                  key={item.label}
                  to={item.to}
                  className="hidden sm:inline-flex px-4 py-2 rounded-lg font-medium bg-gray-200 text-gray-800 hover:bg-gray-300 transition-colors"
                >
                  {item.label}
                </Link>
              ) : (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  disabled={item.disabled}
                  className={`hidden sm:inline-flex px-4 py-2 rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    item.variant === 'danger'
                      ? 'bg-red-50 text-red-700 hover:bg-red-100'
                      : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
                  }`}
                >
                  {item.label}
                </button>
              )
            )}
            {actions}
            {secondary.length > 0 && (
              <div className="sm:hidden">
                <ActionMenu items={secondary} size="md" />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
