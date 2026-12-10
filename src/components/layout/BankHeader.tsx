import { matchPath, useLocation } from 'react-router-dom'
import { useBank } from '@/context/BankContext'
import { useAuth } from '@/hooks/useAuth'
import { formatBankTitle, isBankOpen } from '@/utils/testTitle'

interface BankHeaderProps {
  /**
   * Route patterns of the pages whose data depends on the chosen bank. Elsewhere the picker
   * is hidden: on settings pages it means nothing, and on a bank's or a test's own page a
   * different bank in the header only confuses.
   */
  showOn: string[]
}

export function BankHeader({ showOn }: BankHeaderProps) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const { banks, selectedBankId, selectedBank, setSelectedBankId, switchedTo, dismissSwitchNotice, loading } = useBank()

  if (loading) return null
  if (!showOn.some((path) => matchPath({ path, end: true }, pathname))) return null

  if (banks.length === 0) {
    return (
      <div className="bg-amber-50 border-b border-amber-100 px-4 sm:px-6 py-2.5 flex items-center gap-2">
        <span className="text-sm text-amber-700">⚠ Тест банктары әлі жасалмаған</span>
      </div>
    )
  }

  return (
    <>
      <div className="bg-white border-b border-gray-200 px-4 sm:px-6 py-2 sm:py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <label
          htmlFor="bank-select"
          className="hidden sm:inline text-xs font-medium text-gray-400 uppercase tracking-wide shrink-0"
        >
          Тест банкі
        </label>
        {/* На телефоне нативный select открывает системный пикер — удобнее кастомного списка */}
        <select
          id="bank-select"
          aria-label="Тест банкі"
          value={selectedBankId}
          onChange={(e) => setSelectedBankId(e.target.value)}
          className="min-w-0 flex-1 sm:flex-none truncate px-2.5 py-1 pointer-coarse:py-2 text-sm font-medium text-gray-800 bg-white border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
        >
          {banks.map((b) => (
            <option key={b.id} value={b.id}>
              {isBankOpen(b) ? '' : '🔒 '}{formatBankTitle(b)}
            </option>
          ))}
        </select>
        {selectedBank && !isBankOpen(selectedBank) && (
          <span className="text-xs text-gray-500">
            {user?.role === 'moderator' ? '🔒 Жабық — тек қарауға болады' : '🔒 Модераторлар үшін жабық'}
          </span>
        )}
      </div>
      {switchedTo && (
        <div className="bg-blue-50 border-b border-blue-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="min-w-0 flex-1 text-sm text-blue-800">
            Тест банкі ауысты: <strong>{formatBankTitle(switchedTo)}</strong>. Жаңа тесттер осы банкте жасалады.
          </span>
          <button
            onClick={dismissSwitchNotice}
            className="ml-auto py-1 pointer-coarse:py-2 text-sm font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
          >
            Түсінікті
          </button>
        </div>
      )}
    </>
  )
}
