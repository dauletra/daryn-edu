/**
 * Калькулятор инструментов ученика: разбор выражения и правила ввода.
 * Чистые функции — покрыты tests/unit/calculator.test.ts.
 *
 * Выражение хранится так, как его видит ученик: + − × ÷ ( ) √ ² ⁻¹.
 * Единственное исключение — экспонента в продолжении от большого/малого
 * результата («1.5e20»): показывается через prettyExpression как 1.5×10²⁰.
 */

export type CalcErrorCode = 'syntax' | 'div0' | 'domain'

export class CalcError extends Error {
  readonly code: CalcErrorCode
  constructor(code: CalcErrorCode) {
    super(code)
    this.code = code
  }
}

export const CALC_ERROR_MESSAGES: Record<CalcErrorCode, string> = {
  syntax: 'Өрнек толық емес немесе қате',
  div0: 'Нөлге бөлуге болмайды',
  domain: 'Теріс саннан түбір алынбайды',
}

const OPERATORS = '+−×÷'
const isOperator = (c: string | undefined) => c !== undefined && c !== '' && OPERATORS.includes(c)

/** Дописывает недостающие «)» в конец; лишняя «)» — ошибка. */
function closeParens(s: string): string {
  let depth = 0
  for (const c of s) {
    if (c === '(') depth++
    else if (c === ')' && --depth < 0) throw new CalcError('syntax')
  }
  return s + ')'.repeat(depth)
}

/**
 * Вычисляет выражение. Приоритеты: скобки → √, ², ⁻¹ → унарный минус → × ÷ → + −.
 * −3² = −9 (как в школьной математике). Неявное умножение: 2(3), 2√9, (1+1)(2).
 */
export function evaluate(input: string): number {
  const s = closeParens(input.replace(/\s+/g, ''))
  let pos = 0
  const peek = () => s[pos]
  const startsOperand = (c: string | undefined) => c !== undefined && /[0-9.(√]/.test(c)

  function expr(): number {
    let v = term()
    while (peek() === '+' || peek() === '−' || peek() === '-') {
      const op = s[pos++]
      const r = term()
      v = op === '+' ? v + r : v - r
    }
    return v
  }

  function term(): number {
    let v = unary()
    for (;;) {
      const c = peek()
      if (c === '×' || c === '*' || c === '÷' || c === '/') {
        pos++
        const r = unary()
        if (c === '÷' || c === '/') {
          if (r === 0) throw new CalcError('div0')
          v /= r
        } else {
          v *= r
        }
      } else if (startsOperand(c)) {
        v *= power() // неявное умножение
      } else {
        return v
      }
    }
  }

  function unary(): number {
    const c = peek()
    if (c === '−' || c === '-') { pos++; return -unary() }
    if (c === '+') { pos++; return unary() }
    return power()
  }

  function power(): number {
    let v = atom()
    for (;;) {
      if (peek() === '²') { pos++; v *= v }
      else if (s.startsWith('⁻¹', pos)) {
        pos += 2
        if (v === 0) throw new CalcError('div0')
        v = 1 / v
      } else return v
    }
  }

  function atom(): number {
    const c = peek()
    if (c === '(') {
      pos++
      const v = expr()
      if (peek() !== ')') throw new CalcError('syntax')
      pos++
      return v
    }
    if (c === '√') {
      pos++
      const v = unary()
      if (v < 0) throw new CalcError('domain')
      return Math.sqrt(v)
    }
    const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/.exec(s.slice(pos))
    if (!m) throw new CalcError('syntax')
    pos += m[0].length
    if (peek() === '.') throw new CalcError('syntax') // 1.2.3
    return Number(m[0])
  }

  const result = expr()
  if (pos < s.length) throw new CalcError('syntax')
  if (!Number.isFinite(result)) throw new CalcError('syntax')
  return result
}

/** Число для дисплея и для продолжения вычислений: 12 значащих цифр, экспонента для очень больших/малых. */
export function formatNumber(n: number): string {
  const r = Number(n.toPrecision(12))
  if (r === 0) return '0'
  const abs = Math.abs(r)
  if (abs >= 1e12 || abs < 1e-6) return r.toExponential().replace('e+', 'e')
  return String(r)
}

const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻',
}

/** 1.5e20 → 1.5×10²⁰ (только для показа). */
export function prettyExpression(s: string): string {
  return s.replace(/e(-?\d+)/g, (_, p: string) => '×10' + [...p].map((c) => SUPERSCRIPT[c]).join(''))
}

// --- Ввод ---

export type CalcKey =
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.'
  | '+' | '−' | '×' | '÷' | '(' | ')' | '√' | '²' | '⁻¹'
  | 'C' | '←' | '='

export interface CalcState {
  /** Набираемое выражение. */
  expr: string
  /** После «=»: вычисленное выражение (показывается над результатом). */
  history: string | null
  /** После «=»: результат; null — идёт набор. */
  result: string | null
  error: CalcErrorCode | null
}

export const initialCalcState: CalcState = { expr: '', history: null, result: null, error: null }

const openParens = (s: string) => [...s].filter((c) => c === '(').length - [...s].filter((c) => c === ')').length
/** После чего можно ставить ², ⁻¹, ) и бинарный оператор: конец числа или скобки. */
const endsOperand = (s: string) => /[0-9.)²¹]$/.test(s)

function typeKey(expr: string, key: CalcKey): string {
  const last = expr.slice(-1)

  if (/^[0-9]$/.test(key)) return expr + key

  if (key === '.') {
    const number = /[0-9.]*$/.exec(expr)![0]
    if (number.includes('.')) return expr
    return expr + (number === '' ? '0.' : '.')
  }

  if (isOperator(key)) {
    if (expr === '' || last === '(' || last === '√') return key === '−' ? expr + key : expr
    if (isOperator(last)) {
      // 2×−3: минус после × и ÷ — знак числа; иначе оператор заменяется
      if (key === '−' && (last === '×' || last === '÷')) return expr + key
      const base = expr.replace(/[+−×÷]+$/, '')
      if (base === '' || /[(√]$/.test(base)) return key === '−' ? base + key : expr
      return base + key
    }
    return expr + key
  }

  if (key === '(' || key === '√') return expr + key

  if (key === ')') return openParens(expr) > 0 && endsOperand(expr) ? expr + key : expr

  if (key === '²' || key === '⁻¹') return endsOperand(expr) ? expr + key : expr

  return expr
}

export function pressKey(state: CalcState, key: CalcKey): CalcState {
  if (key === 'C') return initialCalcState

  if (state.result !== null) {
    if (key === '=') return state
    // ← после «=» — вернуться к выражению и исправить его
    if (key === '←') return { ...initialCalcState, expr: state.history ?? '' }
    // Новое число начинает новое вычисление; оператор продолжает от результата
    const continues = isOperator(key) || key === '²' || key === '⁻¹' || key === ')'
    return { ...initialCalcState, expr: typeKey(continues ? state.result : '', key) }
  }

  if (key === '←') {
    const expr = state.expr.endsWith('⁻¹') ? state.expr.slice(0, -2) : state.expr.slice(0, -1)
    return { ...state, expr: expr.replace(/e-?$/, ''), error: null }
  }

  if (key === '=') {
    if (!state.expr) return state
    try {
      const value = evaluate(state.expr)
      const history = state.expr + ')'.repeat(Math.max(0, openParens(state.expr)))
      return { expr: '', history, result: formatNumber(value), error: null }
    } catch (err) {
      return { ...state, error: err instanceof CalcError ? err.code : 'syntax' }
    }
  }

  return { ...state, expr: typeKey(state.expr, key), error: null }
}
