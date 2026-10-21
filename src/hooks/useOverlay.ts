import { useEffect } from 'react'

/** Закрытие оверлея по Escape. */
export function useEscapeKey(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [active, onEscape])
}

// Счётчик, чтобы вложенные оверлеи (модалка поверх меню) не сняли блокировку раньше времени
let lockCount = 0

/** Блокирует прокрутку страницы под открытым оверлеем. */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    lockCount++
    document.documentElement.style.overflow = 'hidden'
    return () => {
      lockCount--
      if (lockCount === 0) document.documentElement.style.overflow = ''
    }
  }, [active])
}
