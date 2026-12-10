import { useLayoutEffect } from 'react'
import { useTimer } from '@/hooks/useTimer'

interface TestTimerProps {
  /** Момент окончания (мс, часы клиента); null — таймер не запущен. */
  deadlineMs: number | null
  onExpire: () => void
}

/**
 * Обратный отсчёт в шапке теста. Отдельный компонент, чтобы ежесекундное
 * обновление перерисовывало только его, а не всю страницу с вопросом и инструментами.
 */
export function TestTimer({ deadlineMs, onExpire }: TestTimerProps) {
  const { formatted, start, isWarning, timeLeft } = useTimer(onExpire)

  // layout: без кадра «00:00» до запуска
  useLayoutEffect(() => {
    if (deadlineMs !== null) start(Math.max(0, Math.round((deadlineMs - Date.now()) / 1000)))
  }, [deadlineMs, start])

  return (
    <div
      role="timer"
      aria-label="Қалған уақыт"
      className={`shrink-0 text-xl sm:text-2xl font-mono font-bold tabular-nums ${
        isWarning ? (timeLeft <= 60 ? 'text-red-600 animate-pulse' : 'text-orange-500') : 'text-gray-800'
      }`}
    >
      {formatted}
    </div>
  )
}
