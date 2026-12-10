import { NavLink } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'

/**
 * One "Нәтижелер" section instead of three separate menu items: by class (results),
 * by parallel (analytics) and, for the admin, the printable report. The pages stay
 * separate routes; the tabs only join them.
 */
export function ResultsTabs() {
  const { user } = useAuth()
  const base = user?.role === 'admin' ? '/admin' : '/moderator'
  const tabs = [
    { to: `${base}/results`, label: 'Сынып нәтижелері' },
    { to: `${base}/analytics`, label: 'Параллель талдауы' },
    ...(user?.role === 'admin' ? [{ to: '/admin/report', label: 'Анықтама' }] : []),
  ]

  return (
    <nav aria-label="Нәтижелер" className="-mt-1 mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-gray-200">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end
          className={({ isActive }) =>
            `shrink-0 whitespace-nowrap px-4 py-2 pointer-coarse:py-3 text-sm font-medium transition-colors ${
              isActive ? 'border-b-2 border-blue-600 text-blue-600' : 'text-gray-500 hover:text-gray-700'
            }`
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
