// Tool dock sizing: the question keeps enough room, the panel never collapses.
import { describe, expect, test } from 'vitest'
import {
  MIN_DOCK_HEIGHT,
  MIN_DOCK_WIDTH,
  MIN_QUESTION_HEIGHT,
  MIN_QUESTION_WIDTH,
  clampDockHeight,
  clampDockWidth,
  defaultDockWidth,
} from '@/components/testing/toolsConfig'

describe('tool dock size', () => {
  test('default width: narrow for calculator only, ~58% for tables', () => {
    expect(defaultDockWidth(1024, true)).toBe(360)
    expect(defaultDockWidth(1024, false)).toBe(594)
    expect(defaultDockWidth(1366, false)).toBe(792)
    expect(defaultDockWidth(1920, false)).toBe(860)
  })

  test('width keeps room for the question and a usable panel', () => {
    expect(clampDockWidth(2000, 1024)).toBe(1024 - MIN_QUESTION_WIDTH)
    expect(clampDockWidth(100, 1024)).toBe(MIN_DOCK_WIDTH)
  })

  test('height keeps room for the question', () => {
    expect(clampDockHeight(2000, 1024)).toBe(1024 - MIN_QUESTION_HEIGHT)
    expect(clampDockHeight(50, 1024)).toBe(MIN_DOCK_HEIGHT)
  })
})
