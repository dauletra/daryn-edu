import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

const COLS = {
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-3',
  4: 'md:grid-cols-4',
  5: 'md:grid-cols-3 lg:grid-cols-5',
}

interface StatGridProps {
  children: ReactNode
  /** Колонок на ≥ md. На телефоне всегда 2. */
  cols?: keyof typeof COLS
  className?: string
}

export function StatGrid({ children, cols = 4, className = 'mb-6' }: StatGridProps) {
  return <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${COLS[cols]} ${className}`}>{children}</div>
}

const TONES = {
  neutral: 'bg-white text-gray-900 shadow-sm',
  blue: 'bg-blue-50 text-blue-700',
  green: 'bg-green-50 text-green-700',
  purple: 'bg-purple-50 text-purple-700',
  orange: 'bg-orange-50 text-orange-700',
  red: 'bg-red-50 text-red-700',
}

interface StatCardProps {
  label: ReactNode
  value: ReactNode
  hint?: ReactNode
  tone?: keyof typeof TONES
  to?: string
}

export function StatCard({ label, value, hint, tone = 'neutral', to }: StatCardProps) {
  const body = (
    <>
      <div className="text-2xl sm:text-3xl font-bold tabular-nums">{value}</div>
      <div className="mt-1 text-sm opacity-90">{label}</div>
      {hint && <div className="mt-1 text-xs opacity-70">{hint}</div>}
    </>
  )
  const className = `block min-w-0 rounded-xl p-4 sm:p-6 ${TONES[tone]}`

  return to ? (
    <Link to={to} className={`${className} hover:shadow-md transition-shadow`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}
