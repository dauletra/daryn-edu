import { memo } from 'react'

/**
 * Standard electrochemical activity series used in Kazakh/Russian school chemistry.
 * Order matters: from most active (Li) to least active (Au).
 * Hydrogen marks the boundary — metals before H displace it from acids.
 */
const SERIES = [
  'Li', 'K', 'Ba', 'Ca', 'Na', 'Mg', 'Al', 'Mn', 'Zn', 'Cr',
  'Fe', 'Cd', 'Co', 'Ni', 'Sn', 'Pb', 'H', 'Cu', 'Hg', 'Ag', 'Pt', 'Au',
]

/** Цвет — по группе из правил ниже (и из легенды): до Mg — с водой, Mg–Pb — средние, после H — малоактивные. */
function getCellColor(sym: string): string {
  const i = SERIES.indexOf(sym)
  if (sym === 'H') return 'bg-blue-100 text-blue-900 border-blue-500'
  if (i < SERIES.indexOf('Mg')) return 'bg-red-100 text-red-900'
  if (i < SERIES.indexOf('H')) return 'bg-yellow-100 text-yellow-900'
  return 'bg-slate-200 text-slate-700'
}

/** Ряд активности (вкладка панели инструментов). На широкой панели — одной строкой, на узкой — две по 11. */
export const ActivitySeries = memo(function ActivitySeries() {
  return (
    <div>
      {/* Series row */}
      <ol aria-label="Белсенділігі кему ретімен" className="grid grid-cols-11 @min-[620px]:grid-cols-22 gap-1 mb-2">
        {SERIES.map((sym) => {
          const isH = sym === 'H'
          return (
            <li
              key={sym}
              className={`flex items-center justify-center h-11 min-w-0 rounded-md border-2 font-bold text-sm @min-[900px]:text-base ${getCellColor(sym)} ${isH ? 'border-blue-500' : 'border-transparent'}`}
              title={isH ? 'Сутегі — белсенділік шегі' : undefined}
            >
              {sym}
            </li>
          )
        })}
      </ol>

      {/* Direction arrow */}
      <div className="flex items-center justify-between text-xs text-gray-600 px-1 mb-3">
        <span>← Белсенділігі артады</span>
        <span>Белсенділігі кемиді →</span>
      </div>

      {/* Rules / notes */}
      <div className="px-3 py-2 bg-gray-50 rounded-lg border border-gray-200 text-sm leading-relaxed text-gray-700">
        <div className="font-semibold text-gray-800 mb-1">Негізгі ережелер:</div>
        <ul className="list-disc pl-4 space-y-0.5">
          <li>
            <span className="font-medium">Сутегіге дейінгі металдар</span> сұйылтылған
            қышқылдардан (HCl, H₂SO₄) сутегін ығыстырады.
          </li>
          <li>
            <span className="font-medium">Әр металл</span> өзінен оң жақтағы металды оның тұзынан ығыстырып шығарады
            (мысалы, Fe + CuSO₄ → FeSO₄ + Cu).
          </li>
          <li>
            <span className="font-medium">Li, K, Ba, Ca, Na</span> — сумен бөлме температурасында әрекеттесіп, сілті береді.
          </li>
          <li>
            <span className="font-medium">Mg–Pb</span> сумен қыздырған кезде ғана әрекеттеседі.
          </li>
          <li>
            <span className="font-medium">Cu, Hg, Ag, Pt, Au</span> — сумен де, сұйылтылған қышқылдармен де әрекеттеспейді.
          </li>
        </ul>
      </div>

      {/* Legend */}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
        <div className="flex items-center gap-1">
          <span className="inline-block w-3 h-3 bg-red-100 rounded-sm" />
          <span>Өте белсенді</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="inline-block w-3 h-3 bg-yellow-100 rounded-sm" />
          <span>Орташа</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="inline-block w-3 h-3 bg-blue-100 border border-blue-500 rounded-sm" />
          <span>Сутегі (шек)</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="inline-block w-3 h-3 bg-slate-200 rounded-sm" />
          <span>Аз белсенді</span>
        </div>
      </div>
    </div>
  )
})
