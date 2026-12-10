import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getDashboardCounts, getClasses, getTestsByBank, getCompletedCountsByClass } from '@/services/db'
import { useBank } from '@/context/BankContext'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatGrid, StatCard } from '@/components/ui/StatGrid'
import { Badge } from '@/components/ui/Badge'
import { formatBankTitle, isBankOpen } from '@/utils/testTitle'
import { summarizeQuarter, type SubjectLevelCell } from '@/utils/quarterSummary'

/**
 * Start page of the admin: what is going on in the quarter chosen in the header
 * (by default the newest bank) and what still needs doing.
 */
export function AdminDashboard() {
  const { selectedBankId, selectedBank, loading: loadingBanks } = useBank()
  // Только числа: агрегатные запросы вместо четырёх коллекций целиком
  const { data: counts } = useFirestoreQuery(() => getDashboardCounts())
  const { data: classes, loading: loadingClasses } = useFirestoreQuery(() => getClasses())
  const { data: tests, loading: loadingTests } = useFirestoreQuery(
    () => (selectedBankId ? getTestsByBank(selectedBankId) : Promise.resolve([])),
    [selectedBankId]
  )

  const summary = useMemo(
    () => (selectedBank && tests && classes ? summarizeQuarter(selectedBank, tests, classes) : null),
    [selectedBank, tests, classes]
  )

  // Сколько попыток сдано по каждому классу — счётчик на класс (≈1 read), не сами результаты
  const classIdsKey = summary?.classes.map((r) => r.cls.id).join(',') ?? ''
  const { data: completed } = useFirestoreQuery(
    () => (selectedBankId && classIdsKey ? getCompletedCountsByClass(selectedBankId, classIdsKey.split(',')) : Promise.resolve(new Map<string, number>())),
    [selectedBankId, classIdsKey]
  )

  if (loadingBanks || loadingClasses || loadingTests) return <LoadingSpinner />

  if (!selectedBank || !summary) {
    return (
      <div>
        <PageHeader title="Басты бет" />
        <div className="bg-white rounded-xl shadow-sm p-6 text-sm text-gray-600">
          <p>Тест банктары әлі жоқ. Тоқсан жұмысы банк жасаудан басталады.</p>
          <Link to="/admin/test-banks" className="mt-3 inline-block text-blue-600 hover:text-blue-800">Тест банкін жасау →</Link>
        </div>
      </div>
    )
  }

  const bankPath = `/admin/test-banks/${selectedBank.id}`
  const offBank = summary.classes.filter((r) => !r.onBank).length
  const cells = summary.subjects.flatMap((s) => summary.levels.map((l) => summary.cell(s.subjectId, l)))
  const unassigned = cells.filter((c) => c.state === 'unassigned' || c.state === 'partial').length
  const drafts = (tests ?? []).filter((t) => !t.published).length
  const totalExpected = summary.classes.reduce((n, r) => n + r.expectedAttempts, 0)
  const totalDone = summary.classes.reduce((n, r) => n + (completed?.get(r.cls.id) ?? 0), 0)

  // A bank of a past year has no current classes: it is history, there is nothing to do
  const pastYear = summary.classes.length === 0
  const todo = [
    (tests ?? []).length === 0 && {
      text: isBankOpen(selectedBank)
        ? 'Банкте тесттер әлі жоқ'
        : 'Банкте тесттер әлі жоқ, банк модераторларға жабық — тест жасау үшін оны ашыңыз',
      to: bankPath,
    },
    offBank > 0 && { text: `${offBank} сыныпта басқа банк белсенді — оқушылар бұл тоқсанның тесттерін көрмейді`, to: bankPath },
    unassigned > 0 && { text: `${unassigned} пән/параллель: кейбір сыныпқа тест тағайындалмаған`, to: bankPath },
    drafts > 0 && { text: `${drafts} тест әлі жоба күйінде`, to: bankPath },
  ].filter((x): x is { text: string; to: string } => !!x)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className=""
        title="Ағымдағы тоқсан"
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span>{formatBankTitle(selectedBank)}</span>
            <Badge variant={isBankOpen(selectedBank) ? 'success' : 'info'}>
              {isBankOpen(selectedBank) ? 'Модераторларға ашық' : '🔒 Модераторларға жабық'}
            </Badge>
          </span>
        }
        actions={<Link to={bankPath} className="text-sm text-blue-600 hover:text-blue-800 whitespace-nowrap">Банкке өту →</Link>}
      />

      {/* Что сделать: только то, что требует действия */}
      {pastYear ? (
        <section className="rounded-xl p-4 text-sm bg-gray-50 border border-gray-200 text-gray-600">
          Бұл банкте ағымдағы сыныптар жоқ (өткен оқу жылы). Ағымдағы тоқсанды жоғарыдағы тізімнен таңдаңыз.
        </section>
      ) : (
      <section className={`rounded-xl p-4 text-sm ${todo.length ? 'bg-amber-50 border border-amber-200' : 'bg-green-50 border border-green-100'}`}>
        {todo.length === 0 ? (
          <p className="text-green-800">Барлығы дайын: тесттер жарияланған, сыныптарға тағайындалған, банк оқушыларға белсенді.</p>
        ) : (
          <>
            <p className="font-medium text-amber-900 mb-1">Назар аударыңыз</p>
            <ul className="flex flex-col gap-1">
              {todo.map((item) => (
                <li key={item.text}>
                  <Link to={item.to} className="text-amber-800 hover:text-amber-950 underline-offset-2 hover:underline">
                    {item.text} →
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      )}

      {/* Пән × параллель: где теста нет, где черновик, где не назначен */}
      <section>
        <h2 className="text-base font-semibold text-gray-800 mb-2">Тесттер: пән × параллель</h2>
        {summary.subjects.length === 0 ? (
          <p className="text-sm text-gray-500">Бұл банкте тесттер әлі жоқ.</p>
        ) : (
          <>
            <div className="bg-white rounded-xl shadow-sm overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="sticky left-0 z-10 bg-gray-50 text-left px-4 py-3 font-medium text-gray-500">Пән</th>
                    {summary.levels.map((l) => (
                      <th key={l} className="px-3 py-3 font-medium text-gray-500 text-center whitespace-nowrap">{l} сынып</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {summary.subjects.map((s) => (
                    <tr key={s.subjectId}>
                      <td className="sticky left-0 z-10 bg-white px-4 py-2.5 font-medium text-gray-900 whitespace-nowrap">{s.subject}</td>
                      {summary.levels.map((l) => (
                        <td key={l} className="px-3 py-2.5 text-center">
                          <CellBadge cell={summary.cell(s.subjectId, l)} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-gray-500">
              Сан — тест тағайындалған сыныптар / параллельдегі сыныптар. «—» — тест жоқ.
            </p>
          </>
        )}
      </section>

      {/* Сыныптар: активный банк и сколько сдано */}
      {summary.classes.length > 0 && (
        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
            <h2 className="text-base font-semibold text-gray-800">Сыныптар</h2>
            {totalExpected > 0 && (
              <span className="text-sm text-gray-500">Барлығы тапсырылды: {totalDone} / {totalExpected}</span>
            )}
          </div>
          <div className="bg-white rounded-xl shadow-sm overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-gray-500">Сынып</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-500">Белсенді банк</th>
                  <th className="text-center px-4 py-3 font-medium text-gray-500">Тесттер</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-500 min-w-40">Тапсырылды</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {summary.classes.map((r) => {
                  const done = completed?.get(r.cls.id)
                  const pct = r.expectedAttempts > 0 && done !== undefined ? Math.min(100, Math.round((done / r.expectedAttempts) * 100)) : null
                  return (
                    <tr key={r.cls.id} className="hover:bg-gray-50">
                      <td className="px-4 py-2.5">
                        <Link to={`/admin/classes/${r.cls.id}`} className="font-medium text-gray-900 hover:text-blue-600">{r.cls.name}</Link>
                      </td>
                      <td className="px-4 py-2.5">
                        {r.onBank
                          ? <span className="text-green-700">✓ Осы банк</span>
                          : <span className="text-red-600">Басқа банк</span>}
                      </td>
                      <td className="px-4 py-2.5 text-center text-gray-700">{r.bankTests || <span className="text-gray-300">—</span>}</td>
                      <td className="px-4 py-2.5">
                        {pct === null ? (
                          <span className="text-gray-300">—</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 flex-1 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
                              <div className={`h-full rounded-full ${pct === 100 ? 'bg-green-500' : 'bg-blue-500'}`} style={{ width: `${pct}%` }} />
                            </div>
                            <span className="text-gray-600 whitespace-nowrap tabular-nums">{done} / {r.expectedAttempts}</span>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Общие числа — справочно, внизу */}
      <section>
        <h2 className="text-base font-semibold text-gray-800 mb-2">Жалпы</h2>
        <StatGrid cols={4}>
          <StatCard label="Модераторлар" value={counts?.moderators ?? '—'} to="/admin/moderators" />
          <StatCard label="Оқушылар" value={counts?.students ?? '—'} to="/admin/students" />
          <StatCard label="Сыныптар" value={counts?.classes ?? '—'} to="/admin/classes" />
          <StatCard label="Тесттер" value={counts?.tests ?? '—'} to="/admin/test-banks" />
        </StatGrid>
      </section>
    </div>
  )
}

function CellBadge({ cell }: { cell: SubjectLevelCell }) {
  const ratio = `${cell.assignedClasses}/${cell.parallelClasses}`
  switch (cell.state) {
    case 'none':
      return <span className="text-gray-300">—</span>
    case 'draft':
      return <Badge variant="warning">Жоба</Badge>
    case 'noClasses':
      return <Badge variant="info">Сынып жоқ</Badge>
    case 'unassigned':
      return <span title="Сыныптарға тағайындалмаған"><Badge variant="danger">{ratio}</Badge></span>
    case 'partial':
      return <span title="Кейбір сыныпқа тағайындалмаған"><Badge variant="warning">{ratio}</Badge></span>
    case 'ready':
      return <Badge variant="success">✓ {ratio}</Badge>
  }
}
