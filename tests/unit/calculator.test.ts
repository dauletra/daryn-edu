import { describe, expect, test } from 'vitest'
import {
  CalcError,
  evaluate,
  formatNumber,
  initialCalcState,
  pressKey,
  prettyExpression,
  type CalcKey,
  type CalcState,
} from '@/utils/calculator'

const calc = (expr: string) => formatNumber(evaluate(expr))
const errorOf = (expr: string) => {
  try {
    evaluate(expr)
    return null
  } catch (e) {
    return e instanceof CalcError ? e.code : 'unknown'
  }
}

/** Нажимает клавиши по одной; '⁻¹' и многосимвольные клавиши — через пробел-разделитель не нужны. */
function press(keys: CalcKey[], from: CalcState = initialCalcState): CalcState {
  return keys.reduce(pressKey, from)
}
const k = (s: string) => [...s.replace('⁻¹', '\u0000')].map((c) => (c === '\u0000' ? '⁻¹' : c)) as CalcKey[]

describe('evaluate', () => {
  test('order of operations and parentheses', () => {
    expect(calc('2+3×4')).toBe('14')
    expect(calc('(2+3)×4')).toBe('20')
    expect(calc('10÷4')).toBe('2.5')
    expect(calc('10−2−3')).toBe('5')
    expect(calc('10÷3')).toBe('3.33333333333')
    expect(calc('0.1+0.2')).toBe('0.3')
  })

  test('square, inverse, root', () => {
    expect(calc('3²')).toBe('9')
    expect(calc('3²²')).toBe('81')
    expect(calc('4⁻¹')).toBe('0.25')
    expect(calc('√16')).toBe('4')
    expect(calc('√(9+16)')).toBe('5')
    expect(calc('√2²')).toBe('2')
  })

  test('unary minus binds looser than ²: −3² = −9', () => {
    expect(calc('−3²')).toBe('-9')
    expect(calc('(−3)²')).toBe('9')
    expect(calc('2×−3')).toBe('-6')
    expect(calc('−−2')).toBe('2')
  })

  test('implicit multiplication', () => {
    expect(calc('2(3)')).toBe('6')
    expect(calc('2√9')).toBe('6')
    expect(calc('(1+1)(2+3)')).toBe('10')
    expect(calc('3²2')).toBe('18')
  })

  test('missing closing parentheses are added', () => {
    expect(calc('(2+3')).toBe('5')
    expect(calc('2×(3+(4')).toBe('14')
  })

  test('errors', () => {
    expect(errorOf('1.2.3')).toBe('syntax')
    expect(errorOf('2+')).toBe('syntax')
    expect(errorOf('()')).toBe('syntax')
    expect(errorOf('2+3)')).toBe('syntax')
    expect(errorOf('7÷0')).toBe('div0')
    expect(errorOf('0⁻¹')).toBe('div0')
    expect(errorOf('√−4')).toBe('domain')
  })

  test('large and small numbers', () => {
    expect(calc('9999999×9999999×9999999')).toBe('9.999997e20')
    expect(calc('1÷3000000000')).toBe('3.33333333333e-10')
    expect(calc('1.5e20×2')).toBe('3e20')
    expect(prettyExpression('6.02e23')).toBe('6.02×10²³')
    expect(prettyExpression('1e-7×2')).toBe('1×10⁻⁷×2')
  })
})

describe('pressKey', () => {
  test('typing and evaluating', () => {
    const s = press([...k('2+3'), '='])
    expect(s).toMatchObject({ history: '2+3', result: '5', expr: '' })
  })

  test('only one decimal point per number', () => {
    expect(press(k('1.2.3')).expr).toBe('1.23')
    expect(press(k('.5+.')).expr).toBe('0.5+0.')
  })

  test('operator replaces the previous one; minus after × and ÷ is a sign', () => {
    expect(press(k('5+×')).expr).toBe('5×')
    expect(press(k('5×−')).expr).toBe('5×−')
    expect(press(k('5×−+')).expr).toBe('5+')
    expect(press(k('+×5')).expr).toBe('5')
    expect(press(k('−5')).expr).toBe('−5')
    expect(press(k('(×−')).expr).toBe('(−')
  })

  test('postfix and ) only after an operand', () => {
    expect(press(k('5+²')).expr).toBe('5+')
    expect(press(['²']).expr).toBe('')
    expect(press(k('2)')).expr).toBe('2')
    expect(press(k('(2)')).expr).toBe('(2)')
    expect(press(k('(2+)')).expr).toBe('(2+')
  })

  test('after = : operator continues from the result, digit starts over', () => {
    const done = press([...k('2+3'), '='])
    expect(press(k('×4'), done).expr).toBe('5×4')
    expect(press(['×', '4', '='], done).result).toBe('20')
    expect(press(['7'], done)).toMatchObject({ expr: '7', result: null })
    expect(press(['²'], done).expr).toBe('5²')
    expect(press(['='], done)).toBe(done)
  })

  test('← after = returns to the expression', () => {
    const done = press([...k('(2+3'), '='])
    expect(done.history).toBe('(2+3)')
    expect(press(['←'], done)).toMatchObject({ expr: '(2+3)', result: null })
  })

  test('← removes ⁻¹ as one key and a dangling exponent', () => {
    expect(press([...k('4⁻¹'), '←']).expr).toBe('4')
    const big = press([...k('9999999×9999999×9999999'), '=', '×', '2', '='])
    expect(big.result).toBe('1.9999994e21')
    expect(press(['←'], { ...initialCalcState, expr: '1.5e2' }).expr).toBe('1.5')
  })

  test('error keeps the expression and clears on the next key', () => {
    const bad = press([...k('7÷0'), '='])
    expect(bad).toMatchObject({ expr: '7÷0', error: 'div0', result: null })
    expect(press(['←'], bad)).toMatchObject({ expr: '7÷', error: null })
    expect(press(['C'], bad)).toEqual(initialCalcState)
  })
})
