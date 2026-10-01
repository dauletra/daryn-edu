import { useEffect, useRef } from 'react'

/**
 * Calls `refresh` when the user returns to the tab/window,
 * at most once per `minIntervalMs` (counted from mount or the previous call).
 */
export function useRefreshOnFocus(refresh: () => void, minIntervalMs: number, enabled = true) {
  const refreshRef = useRef(refresh)
  const lastRunRef = useRef(0)

  useEffect(() => {
    refreshRef.current = refresh
  }, [refresh])

  useEffect(() => {
    if (!enabled) return
    lastRunRef.current = Date.now()
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastRunRef.current < minIntervalMs) return
      lastRunRef.current = Date.now()
      refreshRef.current()
    }
    // visibilitychange: tab switch / minimize; focus: switching between windows
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
    }
  }, [minIntervalMs, enabled])
}
