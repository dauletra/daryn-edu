// Reference data of the student test tools: periodic table and solubility table.
import { describe, expect, test } from 'vitest'
import { ELEMENTS, gridPosition, getPeriod } from '@/data/periodicTable'
import { ANIONS, CATIONS, SOLUBILITY, SOLUBILITY_LABELS } from '@/data/solubility'

describe('periodic table', () => {
  test('118 elements, numbered 1..118', () => {
    expect(ELEMENTS.map((e) => e.n)).toEqual(Array.from({ length: 118 }, (_, i) => i + 1))
  })

  test('every element has its own cell', () => {
    const cells = new Map<string, number>()
    for (const e of ELEMENTS) {
      const { row, col } = gridPosition(e.n)
      expect(row, `${e.sym} has no cell`).toBeGreaterThan(0)
      const key = `${row},${col}`
      expect(cells.get(key), `${e.sym} shares a cell`).toBeUndefined()
      cells.set(key, e.n)
    }
  })

  test('names, masses and periods are filled in', () => {
    for (const e of ELEMENTS) {
      expect(e.nameKz, e.sym).toBeTruthy()
      // Number, or "[98]"-style mass number of the most stable isotope
      if (typeof e.mass === 'number') expect(e.mass, e.sym).toBeGreaterThan(0)
      else expect(e.mass, e.sym).toMatch(/^\[\d+\]$/)
    }
    expect([1, 3, 11, 19, 37, 55, 87].map(getPeriod)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })
})

describe('solubility table', () => {
  test('one value per cation × anion, all with a legend', () => {
    expect(SOLUBILITY).toHaveLength(CATIONS.length)
    for (const row of SOLUBILITY) {
      expect(row).toHaveLength(ANIONS.length)
      for (const v of row) expect(Object.keys(SOLUBILITY_LABELS)).toContain(v)
    }
  })
})
