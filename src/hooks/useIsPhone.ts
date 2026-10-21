import { useState } from 'react'
import type { DeviceType } from '@/types'

// Короче этой стороны экрана — телефон. Самые крупные телефоны ~440px,
// самые маленькие планшеты (iPad mini) ~744px.
const PHONE_MAX_SHORT_SIDE = 600

interface NavigatorUAData {
  mobile?: boolean
}

/**
 * Определяет телефон (не планшет и не узкое окно десктопа).
 * Смотрим на физический экран, а не на viewport: поворот телефона в ландшафт
 * и режим «версия для ПК» не меняют короткую сторону экрана.
 * Это клиентская проверка — обойти её можно, поэтому она не заменяет
 * серверных ограничений.
 */
export function isPhoneDevice(): boolean {
  if (typeof window === 'undefined') return false

  const hasTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
  if (!hasTouch) return false

  const shortSide = Math.min(window.screen.width, window.screen.height)
  // 0 — размер неизвестен (скрытая вкладка/webview), решаем по UA ниже
  if (shortSide > 0 && shortSide < PHONE_MAX_SHORT_SIDE) return true

  // Chromium: Client Hints прямо говорят, мобильное ли устройство (Android-планшеты → false)
  const uaData = (navigator as Navigator & { userAgentData?: NavigatorUAData }).userAgentData
  if (uaData?.mobile !== undefined) return uaData.mobile

  // Safari/Firefox: iPad в десктопном UA сюда не попадает
  return /iPhone|iPod|Android.+Mobile/i.test(navigator.userAgent)
}

/** Грубая классификация для аудита результата: сенсорный не-телефон считаем планшетом. */
export function getDeviceType(): DeviceType {
  if (isPhoneDevice()) return 'phone'
  return window.matchMedia('(pointer: coarse)').matches ? 'tablet' : 'desktop'
}

/** Тип устройства не меняется за время сессии — вычисляем один раз. */
export function useIsPhone(): boolean {
  const [isPhone] = useState(isPhoneDevice)
  return isPhone
}
