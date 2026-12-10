import { memo, useState } from 'react'
import {
  CATIONS,
  ANIONS,
  SOLUBILITY,
  SOLUBILITY_COLORS,
  SOLUBILITY_LABELS,
  type Solubility,
} from '@/data/solubility'

/**
 * Таблица растворимости (вкладка панели инструментов).
 * Нажатие на клетку подсвечивает её строку и столбец и подписывает пару ионов —
 * в сетке 18×13 так не ошибиться строкой (на планшете нет всплывающих подсказок).
 */
export const SolubilityTable = memo(function SolubilityTable() {
  const [picked, setPicked] = useState<{ ci: number; ai: number } | null>(null)

  const value = picked ? (SOLUBILITY[picked.ci][picked.ai] as Solubility) : null

  const headerCell = 'border border-gray-300 px-1.5 py-1 font-mono font-semibold whitespace-nowrap'
  const headerColor = (on: boolean) => (on ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-700')

  return (
    <div>
      <div className="mb-2 min-h-9 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm" aria-live="polite">
        {picked && value ? (
          <span>
            <span className="font-mono font-semibold">{CATIONS[picked.ci].label}</span>
            {' + '}
            <span className="font-mono font-semibold">{ANIONS[picked.ai].label}</span>
            {' — '}
            <span className={`inline-flex items-center justify-center rounded px-1.5 font-bold ${SOLUBILITY_COLORS[value]}`}>
              {value}
            </span>{' '}
            {SOLUBILITY_LABELS[value]}
          </span>
        ) : (
          <span className="text-gray-500">Ұяшықты басыңыз — катион мен анион көрсетіледі</span>
        )}
      </div>

      <table className="w-full border-collapse text-xs @min-[640px]:text-sm">
        <thead>
          <tr>
            <th className={`sticky top-0 left-0 z-20 ${headerCell} ${headerColor(false)} font-sans text-[10px] @min-[640px]:text-xs`}>
              Катион \ Анион
            </th>
            {ANIONS.map((a, ai) => (
              <th key={a.sym} scope="col" className={`sticky top-0 z-10 ${headerCell} ${headerColor(picked?.ai === ai)}`}>
                {a.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CATIONS.map((c, ci) => (
            <tr key={c.sym}>
              <th scope="row" className={`sticky left-0 z-10 text-left ${headerCell} ${headerColor(picked?.ci === ci)}`}>
                {c.label}
              </th>
              {ANIONS.map((a, ai) => {
                const val = SOLUBILITY[ci][ai] as Solubility
                const isPicked = picked?.ci === ci && picked?.ai === ai
                const inCross = picked !== null && (picked.ci === ci || picked.ai === ai)
                return (
                  <td key={ai} className={`border border-gray-300 p-0 ${SOLUBILITY_COLORS[val]}`}>
                    <button
                      type="button"
                      onClick={() => setPicked(isPicked ? null : { ci, ai })}
                      aria-label={`${c.label} ${a.label}: ${SOLUBILITY_LABELS[val]}`}
                      aria-pressed={isPicked}
                      className={`block w-full px-1 py-1 text-center font-semibold cursor-pointer ${
                        isPicked
                          ? 'outline-2 -outline-offset-2 outline-blue-600'
                          : inCross
                            ? 'shadow-[inset_0_0_0_999px_rgba(59,130,246,0.12)]'
                            : ''
                      }`}
                    >
                      {val}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Legend */}
      <div className="mt-3 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">
        <div className="text-xs text-gray-700 flex flex-wrap gap-x-3 gap-y-1">
          {(Object.keys(SOLUBILITY_LABELS) as Solubility[]).map((s) => (
            <div key={s} className="flex items-center gap-1">
              <span className={`inline-flex items-center justify-center w-5 h-5 rounded font-bold ${SOLUBILITY_COLORS[s]}`}>
                {s}
              </span>
              <span>{SOLUBILITY_LABELS[s]}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
})
