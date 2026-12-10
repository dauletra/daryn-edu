import { memo, useMemo, useState } from 'react'
import {
  ELEMENTS,
  gridPosition,
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  getPeriod,
  getGroupLabel,
  formatOx,
  type PeriodicElement,
  type ElementCategory,
} from '@/data/periodicTable'


/**
 * Таблица Менделеева (вкладка панели инструментов).
 * Размеры клеток — от ширины панели (container queries): масса видна в клетке,
 * когда помещается целиком (панель ≥ ~720 px); всегда — в карточке выбранного элемента.
 */
export const PeriodicTable = memo(function PeriodicTable() {
  const [selected, setSelected] = useState<PeriodicElement | null>(null)
  const [query, setQuery] = useState('')

  /** Match against symbol, atomic number, Kazakh and Russian name (case-insensitive, prefix-friendly). */
  const matchedNumbers = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return null
    const set = new Set<number>()
    for (const el of ELEMENTS) {
      if (
        el.sym.toLowerCase() === q ||
        el.sym.toLowerCase().startsWith(q) ||
        String(el.n) === q ||
        el.nameKz.toLowerCase().startsWith(q) ||
        el.nameRu.toLowerCase().startsWith(q)
      ) {
        set.add(el.n)
      }
    }
    return set
  }, [query])

  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Іздеу: H, Fe, 26, темір, железо..."
          aria-label="Элементті іздеу"
          className="flex-1 min-w-0 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          autoComplete="off"
          spellCheck={false}
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            className="px-2 py-1 text-xs text-gray-500 hover:text-gray-800 cursor-pointer"
          >
            Тазалау
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[468px] grid-cols-[repeat(18,minmax(0,1fr))] auto-rows-[36px] @min-[700px]:auto-rows-[46px] @min-[860px]:auto-rows-[54px] gap-[2px]">
          {ELEMENTS.map((el) => {
            const { row, col } = gridPosition(el.n)
            const colors = CATEGORY_COLORS[el.cat]
            const isSelected = selected?.n === el.n
            const isDimmed = matchedNumbers !== null && !matchedNumbers.has(el.n)
            return (
              <button
                key={el.n}
                type="button"
                onClick={() => setSelected(isSelected ? null : el)}
                aria-label={`${el.n}, ${el.nameKz}, ${el.sym}, ${el.mass}`}
                aria-pressed={isSelected}
                style={{ gridRow: row, gridColumn: col }}
                className={`min-w-0 overflow-hidden rounded-sm border text-left px-px py-px cursor-pointer transition-all ${colors} ${
                  isSelected ? 'ring-2 ring-blue-500 ring-offset-1 z-10' : 'border-transparent'
                } ${isDimmed ? 'opacity-25' : ''}`}
              >
                <span className="block text-[8px] @min-[860px]:text-[10px] font-medium leading-none opacity-70">{el.n}</span>
                <span className="block text-[13px] @min-[560px]:text-[15px] @min-[860px]:text-lg font-bold leading-tight">{el.sym}</span>
                <span className="hidden @min-[700px]:block truncate text-[8px] @min-[860px]:text-[10px] tracking-tight leading-none opacity-80">
                  {el.mass}
                </span>
              </button>
            )
          })}

          {/* Placeholder cells linking main table to Ln/An strips */}
          <div
            style={{ gridRow: 6, gridColumn: 3 }}
            className="rounded-sm border border-purple-300 bg-purple-50 text-purple-700 text-[8px] @min-[860px]:text-[10px] leading-none text-center flex items-center justify-center"
          >
            57–71
          </div>
          <div
            style={{ gridRow: 7, gridColumn: 3 }}
            className="rounded-sm border border-pink-300 bg-pink-50 text-pink-700 text-[8px] @min-[860px]:text-[10px] leading-none text-center flex items-center justify-center"
          >
            89–103
          </div>
        </div>
      </div>

      {/* Selection detail */}
      <div className="mt-3 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">
        {selected ? (
          <div className="flex items-start gap-3">
            <div
              className={`flex-shrink-0 w-20 h-20 rounded-lg flex flex-col items-center justify-center ${CATEGORY_COLORS[selected.cat]}`}
            >
              <div className="text-xs opacity-70">{selected.n}</div>
              <div className="text-2xl font-bold leading-none">{selected.sym}</div>
              <div className="text-xs font-medium mt-0.5">{selected.mass}</div>
            </div>
            <div className="flex-1 min-w-0 text-sm leading-relaxed">
              <div className="text-base font-semibold text-gray-900">
                {selected.nameKz}
                <span className="text-gray-400 font-normal ml-2">({selected.nameRu})</span>
              </div>
              <div className="text-gray-500 mb-1">{CATEGORY_LABELS[selected.cat]}</div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                <div>
                  <span className="text-gray-500">Атомдық масса:</span>{' '}
                  <span className="font-medium text-gray-800">{selected.mass}</span>
                </div>
                <div>
                  <span className="text-gray-500">Период:</span>{' '}
                  <span className="font-medium text-gray-800">{getPeriod(selected.n)}</span>
                </div>
                <div>
                  <span className="text-gray-500">Топ:</span>{' '}
                  <span className="font-medium text-gray-800">{getGroupLabel(selected.n)}</span>
                </div>
                {selected.ox && selected.ox.length > 0 && (
                  <div className="col-span-2">
                    <span className="text-gray-500">Тотығу дәрежесі:</span>{' '}
                    <span className="font-mono font-medium text-gray-800">
                      {selected.ox.map(formatOx).join(', ')}
                    </span>
                  </div>
                )}
                {selected.config && (
                  <div className="col-span-2">
                    <span className="text-gray-500">Электрондық конфигурация:</span>{' '}
                    <span className="font-mono font-medium text-gray-800">{selected.config}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-gray-600 flex flex-wrap gap-x-3 gap-y-1">
            <div className="w-full text-gray-500">Элементті басыңыз — массасы, тотығу дәрежесі, конфигурациясы көрсетіледі.</div>
            {(Object.keys(CATEGORY_LABELS) as ElementCategory[]).map((cat) => (
              <div key={cat} className="flex items-center gap-1">
                <span className={`inline-block w-3 h-3 rounded-sm ${CATEGORY_COLORS[cat].split(' ')[0]}`} />
                <span>{CATEGORY_LABELS[cat]}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
})
