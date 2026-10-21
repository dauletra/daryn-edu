import { useCallback, useSyncExternalStore } from 'react'

/** Подписка на CSS media query. Возвращает true, пока запрос совпадает. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** lg (1024px) и шире — десктоп с постоянным сайдбаром. Совпадает с брейкпоинтом Tailwind `lg:`. */
export function useIsDesktop(): boolean {
  return useMediaQuery('(min-width: 1024px)')
}
