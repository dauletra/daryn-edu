import { memo, useEffect, useReducer } from 'react'
import { FloatingTool } from './FloatingTool'
import {
  CALC_ERROR_MESSAGES,
  initialCalcState,
  pressKey,
  prettyExpression,
  type CalcKey,
} from '@/utils/calculator'

interface CalculatorProps {
  open: boolean
  onClose: () => void
}

/** Клавиатура → клавиша калькулятора. */
const KEYBOARD: Record<string, CalcKey> = {
  '+': '+', '-': '−', '*': '×', '/': '÷', '(': '(', ')': ')', '.': '.', ',': '.',
  Enter: '=', '=': '=', Backspace: '←', Delete: 'C',
}

const TOOL_ID = 'calculator'

export const Calculator = memo(function Calculator({ open, onClose }: CalculatorProps) {
  const [state, press] = useReducer(pressKey, initialCalcState)

  // Клавиатура — только когда фокус в окне калькулятора (или ни на чём):
  // Enter на кнопке теста или вариант ответа не превращается в «=».
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const active = document.activeElement
      const inside = active?.closest(`[data-tool="${TOOL_ID}"]`)
      if (!inside && active && active !== document.body) return
      const key = /^[0-9]$/.test(e.key) ? (e.key as CalcKey) : KEYBOARD[e.key]
      if (!key) return
      e.preventDefault()
      press(key)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open])

  const evaluated = state.result !== null
  const main = evaluated ? state.result! : state.expr || '0'
  const shownMain = prettyExpression(main)
  const caption = evaluated
    ? `${prettyExpression(state.history ?? '')} =`
    : state.error
      ? CALC_ERROR_MESSAGES[state.error]
      : ''

  const btn = 'h-11 rounded-lg font-medium text-base transition-colors cursor-pointer select-none'
  const num = `${btn} bg-gray-100 text-gray-900 hover:bg-gray-200 active:bg-gray-300`
  const op = `${btn} bg-blue-100 text-blue-800 hover:bg-blue-200 active:bg-blue-300`
  const fn = `${btn} bg-amber-100 text-amber-800 hover:bg-amber-200 active:bg-amber-300`
  const eq = `${btn} bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800`
  const cl = `${btn} bg-red-100 text-red-700 hover:bg-red-200 active:bg-red-300`

  const key = (k: CalcKey, className: string, label?: string, text: string = k) => (
    <button type="button" onClick={() => press(k)} className={className} aria-label={label}>
      {text}
    </button>
  )

  return (
    <FloatingTool title="Калькулятор" open={open} onClose={onClose} width={280} toolId={TOOL_ID}>
      <div
        className="mb-3 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200 min-h-[76px] flex flex-col items-end justify-end text-right"
        aria-live="polite"
      >
        <div className={`min-h-4 w-full break-all text-xs ${state.error ? 'text-red-600' : 'text-gray-500'}`}>
          {caption}
        </div>
        <div
          className={`w-full break-all font-mono font-semibold leading-tight ${
            shownMain.length > 14 ? 'text-lg' : 'text-2xl'
          } ${state.error ? 'text-red-600' : 'text-gray-900'}`}
        >
          {shownMain}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {key('C', cl, 'Тазалау')}
        {key('←', cl, 'Соңғысын өшіру')}
        {key('(', fn)}
        {key(')', fn)}

        {key('√', fn, 'Түбір')}
        {key('²', fn, 'Квадрат', 'x²')}
        {key('⁻¹', fn, 'Кері сан', '1/x')}
        {key('÷', op, 'Бөлу')}

        {key('7', num)}
        {key('8', num)}
        {key('9', num)}
        {key('×', op, 'Көбейту')}

        {key('4', num)}
        {key('5', num)}
        {key('6', num)}
        {key('−', op, 'Азайту')}

        {key('1', num)}
        {key('2', num)}
        {key('3', num)}
        {key('+', op, 'Қосу')}

        {key('0', `${num} col-span-2`)}
        {key('.', num, 'Үтір')}
        {key('=', eq, 'Тең')}
      </div>
    </FloatingTool>
  )
})
