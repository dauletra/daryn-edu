import type { ComponentType, SVGProps } from 'react'
import { ActivitySeriesIcon, CalculatorIcon, DropletIcon, PeriodicTableIcon } from '@/components/ui/icons'

export type ToolKey = 'calc' | 'table' | 'solubility' | 'activity'

export interface ToolMeta {
  /** Короткая подпись (кнопка в шапке, вкладка). */
  label: string
  /** Полное название (aria-label, подсказка). */
  title: string
  Icon: ComponentType<SVGProps<SVGSVGElement>>
}

export const TOOLS: Record<ToolKey, ToolMeta> = {
  calc: { label: 'Калькулятор', title: 'Калькулятор', Icon: CalculatorIcon },
  table: { label: 'Кесте', title: 'Менделеев кестесі', Icon: PeriodicTableIcon },
  solubility: { label: 'Ерігіштік', title: 'Ерігіштік кестесі', Icon: DropletIcon },
  activity: { label: 'Белсенділік', title: 'Металдардың белсенділік қатары', Icon: ActivitySeriesIcon },
}

/**
 * Панель инструментов справа от вопроса — на широком экране в альбомной ориентации;
 * иначе (планшет в портрете) — снизу под вопросом.
 */
export const DOCK_SIDE_QUERY = '(min-width: 900px) and (orientation: landscape)'

/** Вопросу остаётся не меньше этого — панель не растягивается шире. */
export const MIN_QUESTION_WIDTH = 360
export const MIN_QUESTION_HEIGHT = 240
export const MIN_DOCK_WIDTH = 320
export const MIN_DOCK_HEIGHT = 200

/** Ширина панели по умолчанию: калькулятору хватает узкой, таблицам — больше половины экрана. */
export function defaultDockWidth(viewportWidth: number, onlyCalculator: boolean): number {
  if (onlyCalculator) return 360
  return clampDockWidth(Math.min(860, Math.round(viewportWidth * 0.58)), viewportWidth)
}

export function clampDockWidth(width: number, viewportWidth: number): number {
  return Math.max(MIN_DOCK_WIDTH, Math.min(width, viewportWidth - MIN_QUESTION_WIDTH))
}

export function clampDockHeight(height: number, viewportHeight: number): number {
  return Math.max(MIN_DOCK_HEIGHT, Math.min(height, viewportHeight - MIN_QUESTION_HEIGHT))
}
