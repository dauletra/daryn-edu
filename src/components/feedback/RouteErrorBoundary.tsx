import { useEffect, useMemo } from 'react'
import { useRouteError } from 'react-router-dom'
import { autoReload, canAutoReload, isChunkLoadError } from '@/utils/chunkReload'

export function RouteErrorBoundary() {
  const error = useRouteError()
  // Decided once per error — autoReload() records the time, and a re-render
  // before the reload completes must not flash the error screen
  const willReload = useMemo(() => isChunkLoadError(error) && canAutoReload(), [error])

  useEffect(() => {
    // After a deploy, old clients reference hashed chunk names that no
    // longer exist on the CDN. Reload to pick up the new index.html.
    if (willReload) autoReload()
  }, [willReload])

  if (willReload) return null

  console.error('Route error:', error)

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-gray-50">
      <div className="max-w-md w-full bg-white rounded-xl shadow p-6 text-center">
        <h1 className="text-xl font-bold text-gray-900 mb-2">Қате орын алды</h1>
        <p className="text-sm text-gray-600 mb-4">
          Парақты қайта жүктеп көріңіз. Қате қайталанса, әкімшіге хабарласыңыз.
        </p>
        <button
          onClick={() => window.location.reload()}
          className="px-4 py-2 rounded-lg font-medium bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
        >
          Қайта жүктеу
        </button>
      </div>
    </div>
  )
}
