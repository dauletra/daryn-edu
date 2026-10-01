import { useState, useEffect, useCallback, useRef } from 'react'

interface UseTimerReturn {
  timeLeft: number
  isRunning: boolean
  formatted: string
  start: (seconds: number) => void
  isExpired: boolean
  isWarning: boolean
}

/**
 * Countdown derived from an absolute deadline, so it stays accurate
 * when the browser throttles setInterval in background tabs.
 */
export function useTimer(onExpire?: () => void): UseTimerReturn {
  const [deadline, setDeadline] = useState<number | null>(null)
  const [timeLeft, setTimeLeft] = useState(0)
  const onExpireRef = useRef(onExpire)

  useEffect(() => {
    onExpireRef.current = onExpire
  }, [onExpire])

  useEffect(() => {
    if (deadline === null) return
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setTimeLeft(left)
      if (left === 0) {
        clearInterval(interval)
        setDeadline(null)
        onExpireRef.current?.()
      }
    }
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [deadline])

  const start = useCallback((seconds: number) => {
    setTimeLeft(Math.max(0, seconds))
    setDeadline(Date.now() + seconds * 1000)
  }, [])

  const isRunning = deadline !== null
  const minutes = Math.floor(timeLeft / 60)
  const seconds = timeLeft % 60
  const formatted = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`

  return {
    timeLeft,
    isRunning,
    formatted,
    start,
    isExpired: timeLeft <= 0 && !isRunning,
    isWarning: timeLeft > 0 && timeLeft <= 300, // 5 minutes
  }
}
