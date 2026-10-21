import type { ReactNode } from 'react'
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu'

export interface Column<T> {
  key: string
  header: ReactNode
  cell: (row: T) => ReactNode
  /** Заголовок карточки на мобильном (обычно имя/название). */
  primary?: boolean
  /** Не показывать в мобильной карточке. */
  hideOnMobile?: boolean
  align?: 'left' | 'center' | 'right'
  /** Классы для <td> (десктоп). */
  className?: string
}

interface DataTableProps<T> {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  /** Действия строки — меню «⋯» (на десктопе в последней колонке, на телефоне в углу карточки). */
  actions?: (row: T) => (ActionMenuItem | false | null | undefined)[]
  onRowClick?: (row: T) => void
  rowClassName?: (row: T) => string
  empty?: ReactNode
  /** Брейкпоинт, с которого показывается таблица. По умолчанию md. */
  tableFrom?: 'sm' | 'md' | 'lg'
}

const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' }

// Статические строки — Tailwind должен увидеть классы целиком
const SHOW_TABLE = { sm: 'hidden sm:block', md: 'hidden md:block', lg: 'hidden lg:block' }
const SHOW_CARDS = { sm: 'sm:hidden', md: 'md:hidden', lg: 'lg:hidden' }

/**
 * Таблица на широких экранах (с горизонтальной прокруткой, а не обрезкой),
 * список карточек на узких.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  actions,
  onRowClick,
  rowClassName,
  empty,
  tableFrom = 'md',
}: DataTableProps<T>) {
  if (rows.length === 0) {
    return <>{empty ?? <p className="py-8 text-center text-gray-500">Деректер жоқ</p>}</>
  }

  const primary = columns.find((c) => c.primary) ?? columns[0]
  const secondary = columns.filter((c) => c !== primary && !c.hideOnMobile)
  const rowLabel = (row: T) => {
    const value = primary.cell(row)
    return typeof value === 'string' ? value : undefined
  }

  return (
    <>
      <div className={`${SHOW_TABLE[tableFrom]} overflow-x-auto rounded-xl bg-white shadow-sm`}>
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`whitespace-nowrap px-4 py-3 text-sm font-medium text-gray-500 ${ALIGN[col.align ?? 'left']}`}
                >
                  {col.header}
                </th>
              ))}
              {actions && <th className="w-12" aria-label="Әрекеттер" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`hover:bg-gray-50 ${onRowClick ? 'cursor-pointer' : ''} ${rowClassName?.(row) ?? ''}`}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 text-sm ${ALIGN[col.align ?? 'left']} ${col.className ?? 'text-gray-700'}`}
                  >
                    {col.cell(row)}
                  </td>
                ))}
                {actions && (
                  <td className="px-2 py-1 text-right" onClick={(e) => e.stopPropagation()}>
                    <ActionMenu items={actions(row)} title={rowLabel(row)} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className={`${SHOW_CARDS[tableFrom]} flex flex-col gap-2`}>
        {rows.map((row) => (
          <li
            key={rowKey(row)}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            // Рамка — чтобы карточка читалась и внутри белых секций, а не только на сером фоне
            className={`rounded-xl border border-gray-100 bg-white p-4 shadow-sm ${onRowClick ? 'cursor-pointer active:bg-gray-50' : ''} ${rowClassName?.(row) ?? ''}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 font-medium text-gray-900 break-words">{primary.cell(row)}</div>
              {actions && (
                <div className="-mr-2 -mt-2" onClick={(e) => e.stopPropagation()}>
                  <ActionMenu items={actions(row)} title={rowLabel(row)} />
                </div>
              )}
            </div>
            {secondary.length > 0 && (
              <dl className="mt-2 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                {secondary.map((col) => (
                  <div key={col.key} className="contents">
                    <dt className="text-gray-500">{col.header}</dt>
                    <dd className="min-w-0 break-words text-gray-800">{col.cell(row)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
